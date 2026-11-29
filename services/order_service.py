import re
from datetime import datetime, timezone
from typing import Dict, Any, Tuple, Optional

from extensions import db
from models import Order, Network, Bundle, AuditLog
from providers import get_provider
from gateways import get_gateway


class OrderService:
    """Business logic coordinator for orders, payments, and data bundle fulfillment."""

    GHANA_PREFIXES = {
        "mtn": ["024", "025", "053", "054", "055", "059"],
        "telecel": ["020", "050"],
        "at": ["026", "027", "056", "057"],
    }

    @classmethod
    def clean_phone(cls, phone: str) -> str:
        """Standardize Ghana phone number to 10-digit 0XXXXXXXXX format."""
        digits = re.sub(r"\D", "", phone or "")
        if digits.startswith("233") and len(digits) == 12:
            return "0" + digits[3:]
        return digits

    @classmethod
    def detect_network_from_phone(cls, phone: str) -> Optional[str]:
        """Detect Ghanaian telco network based on standard prefix."""
        cleaned = cls.clean_phone(phone)
        if len(cleaned) < 3:
            return None
        prefix = cleaned[:3]
        for net, prefixes in cls.GHANA_PREFIXES.items():
            if prefix in prefixes:
                return net
        return None

    @classmethod
    def validate_ghana_phone(cls, phone: str) -> Tuple[bool, str]:
        """Validate format of a Ghanaian mobile phone number."""
        cleaned = cls.clean_phone(phone)
        if not (len(cleaned) == 10 and cleaned.startswith("0")):
            return False, "Phone number must be a valid 10-digit Ghanaian mobile number (e.g. 0244123456)."
        return True, cleaned

    @classmethod
    def create_order(
        cls,
        bundle_id: int,
        customer_phone: str,
        recipient_phone: Optional[str] = None,
        callback_url: str = ""
    ) -> Tuple[bool, Dict[str, Any]]:
        """Create a new data purchase order and initiate payment with the gateway."""
        # Validate customer phone (MoMo wallet holder)
        valid_c, clean_customer = cls.validate_ghana_phone(customer_phone)
        if not valid_c:
            return False, {"error": f"Payment phone: {clean_customer}"}

        # Validate recipient phone (defaults to customer phone if not provided)
        recipient = recipient_phone or customer_phone
        valid_r, clean_recipient = cls.validate_ghana_phone(recipient)
        if not valid_r:
            return False, {"error": f"Recipient phone: {clean_recipient}"}

        # Look up bundle
        bundle = db.session.get(Bundle, bundle_id)
        if not bundle or not bundle.is_active:
            return False, {"error": "Selected data bundle is not available or inactive."}

        network = bundle.network
        if not network or not network.is_active:
            return False, {"error": "The telecommunications network for this bundle is unavailable."}

        # Get active gateway and provider
        gateway = get_gateway()
        provider = get_provider()

        # Create Order record in database
        order = Order(
            customer_phone=clean_customer,
            recipient_phone=clean_recipient,
            network_id=network.id,
            bundle_id=bundle.id,
            amount_ghs=bundle.price_ghs,
            status=Order.STATUS_PENDING,
            payment_gateway=gateway.name,
            data_provider=provider.name,
        )
        db.session.add(order)
        db.session.flush()  # populate order.reference & id

        # Log order creation
        db.session.add(AuditLog(
            order_id=order.id,
            event="ORDER_CREATED",
            details=f"Order {order.reference} created for {clean_recipient} ({network.name} {bundle.name})"
        ))

        # Initialize payment with the active gateway
        init_res = gateway.initialize_payment(
            order_reference=order.reference,
            amount_ghs=float(order.amount_ghs),
            customer_phone=clean_customer,
            network_code=network.code,
            callback_url=callback_url
        )

        if not init_res.success:
            order.status = Order.STATUS_FAILED
            order.failure_reason = init_res.instructions
            db.session.commit()
            return False, {"error": init_res.instructions, "reference": order.reference}

        order.gateway_reference = init_res.gateway_reference
        db.session.add(AuditLog(
            order_id=order.id,
            event="PAYMENT_INITIALIZED",
            details=f"Gateway: {gateway.name}, Ref: {init_res.gateway_reference}"
        ))
        db.session.commit()

        # If mock gateway, we can optionally auto-complete for frictionless local testing
        if gateway.name == "mock":
            # Auto-approve payment in local dev test mode
            cls.process_payment_success(order.reference, gateway_reference=init_res.gateway_reference)

        return True, {
            "order_reference": order.reference,
            "status": order.status,
            "amount_ghs": float(order.amount_ghs),
            "payment_url": init_res.payment_url,
            "requires_redirect": init_res.requires_redirect,
            "instructions": init_res.instructions,
            "network": network.name,
            "bundle": bundle.name,
            "recipient": clean_recipient,
        }

    @classmethod
    def process_payment_success(cls, order_reference: str, gateway_reference: Optional[str] = None) -> Tuple[bool, str]:
        """Triggered upon verified payment. Updates order status and calls fulfillment provider."""
        order = Order.query.filter_by(reference=order_reference).first()
        if not order:
            return False, "Order not found"

        if order.status in (Order.STATUS_COMPLETED, Order.STATUS_PROCESSING):
            return True, "Order already fulfilled or in fulfillment"

        order.status = Order.STATUS_PAID
        order.paid_at = datetime.now(timezone.utc)
        if gateway_reference:
            order.gateway_reference = gateway_reference

        db.session.add(AuditLog(
            order_id=order.id,
            event="PAYMENT_RECEIVED",
            details=f"Amount GH₵ {order.amount_ghs:.2f} received via {order.payment_gateway}"
        ))
        db.session.commit()

        # Immediately dispatch data fulfillment to provider
        return cls.fulfill_order(order)

    @classmethod
    def fulfill_order(cls, order: Order) -> Tuple[bool, str]:
        """Dispatches data bundle to recipient phone via active provider."""
        order.status = Order.STATUS_PROCESSING
        db.session.commit()

        provider = get_provider(order.data_provider)
        network = order.network
        bundle = order.bundle

        result = provider.fulfill_bundle(
            recipient_phone=order.recipient_phone,
            network_code=network.code,
            bundle_code=bundle.code,
            amount_mb=bundle.data_amount_mb,
            order_reference=order.reference
        )

        order.provider_reference = result.reference

        if result.success:
            order.status = Order.STATUS_COMPLETED
            order.fulfilled_at = datetime.now(timezone.utc)
            db.session.add(AuditLog(
                order_id=order.id,
                event="FULFILLMENT_SUCCESS",
                details=f"Provider {provider.name}: {result.message} (Ref: {result.reference})"
            ))
            db.session.commit()
            return True, "Data bundle successfully sent to recipient."
        else:
            order.status = Order.STATUS_FAILED
            order.failure_reason = result.message
            db.session.add(AuditLog(
                order_id=order.id,
                event="FULFILLMENT_FAILED",
                details=f"Provider {provider.name} failed: {result.message}"
            ))
            db.session.commit()
            return False, f"Delivery failed: {result.message}"

    @classmethod
    def sync_bundles_from_provider(cls, network_code: str) -> int:
        """Synchronizes bundles and prices directly from provider endpoint into database."""
        network = Network.query.filter_by(code=network_code.lower()).first()
        if not network:
            return 0

        provider = get_provider()
        external_bundles = provider.fetch_bundles(network.code)
        updated_count = 0

        for item in external_bundles:
            bundle = Bundle.query.filter_by(network_id=network.id, code=item["code"]).first()
            if not bundle:
                bundle = Bundle(
                    network_id=network.id,
                    code=item["code"],
                    name=item["name"],
                    data_amount_mb=item.get("data_amount_mb", 1024),
                    validity_type=item.get("validity", "Non-Expiry"),
                    price_ghs=item["price_ghs"],
                    cost_ghs=item.get("cost_ghs", item["price_ghs"]),
                    is_popular=item.get("popular", False),
                    is_active=True,
                )
                db.session.add(bundle)
            else:
                bundle.price_ghs = item["price_ghs"]
                bundle.cost_ghs = item.get("cost_ghs", bundle.cost_ghs)
                bundle.name = item["name"]
                bundle.validity_type = item.get("validity", bundle.validity_type)
            updated_count += 1

        db.session.commit()
        return updated_count
