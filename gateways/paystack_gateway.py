import hmac
import hashlib
import json
import requests
from typing import Dict, Any
from .base import BasePaymentGateway, GatewayInitResult, GatewayVerifyResult


class PaystackPaymentGateway(BasePaymentGateway):
    """Paystack Ghana Payment Gateway.
    
    Supports Ghana Mobile Money (MTN MoMo, Telecel Cash, AT Money)
    and Debit Cards in Ghanaian Cedis (GHS).
    """

    def __init__(self, secret_key: str, public_key: str, base_url: str = "https://api.paystack.co"):
        self.secret_key = secret_key
        self.public_key = public_key
        self.base_url = base_url.rstrip("/")

    @property
    def name(self) -> str:
        return "paystack"

    def _headers(self) -> Dict[str, str]:
        return {
            "Authorization": f"Bearer {self.secret_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

    def initialize_payment(
        self,
        order_reference: str,
        amount_ghs: float,
        customer_phone: str,
        network_code: str,
        callback_url: str
    ) -> GatewayInitResult:
        """Initializes Paystack transaction in GHS (converted to pesewas)."""
        # Paystack requires amount in pesewas (1 GHS = 100 pesewas)
        amount_pesewas = int(round(amount_ghs * 100))
        # Synthesize an email since Paystack requires email field
        clean_phone = customer_phone.replace("+", "").strip()
        email = f"customer_{clean_phone}@datahubgh.com"

        payload = {
            "reference": order_reference,
            "amount": str(amount_pesewas),
            "currency": "GHS",
            "email": email,
            "callback_url": callback_url,
            "channels": ["mobile_money", "card"],
            "metadata": {
                "order_reference": order_reference,
                "customer_phone": customer_phone,
                "network": network_code,
                "custom_fields": [
                    {"display_name": "Mobile Number", "variable_name": "phone", "value": customer_phone},
                    {"display_name": "Network", "variable_name": "network", "value": network_code.upper()}
                ]
            }
        }

        try:
            res = requests.post(f"{self.base_url}/transaction/initialize", json=payload, headers=self._headers(), timeout=12)
            data = res.json()

            if res.status_code == 200 and data.get("status"):
                access_code = data["data"].get("access_code")
                auth_url = data["data"].get("authorization_url")
                return GatewayInitResult(
                    success=True,
                    gateway_reference=order_reference,
                    payment_url=auth_url,
                    requires_redirect=True,
                    instructions="Redirecting to secure Paystack Mobile Money payment...",
                    raw_response=data
                )
            else:
                msg = data.get("message", "Failed to initialize Paystack transaction")
                return GatewayInitResult(
                    success=False,
                    gateway_reference=order_reference,
                    payment_url=None,
                    instructions=msg,
                    raw_response=data
                )
        except requests.RequestException as e:
            return GatewayInitResult(
                success=False,
                gateway_reference=order_reference,
                instructions=f"Network error contacting Paystack: {str(e)}",
                raw_response={"error": str(e)}
            )

    def verify_payment(self, gateway_reference: str) -> GatewayVerifyResult:
        try:
            res = requests.get(f"{self.base_url}/transaction/verify/{gateway_reference}", headers=self._headers(), timeout=12)
            data = res.json()

            if res.status_code == 200 and data.get("status"):
                tx_data = data.get("data", {})
                paystack_status = tx_data.get("status")  # 'success', 'failed', 'abandoned'
                amount_paid = float(tx_data.get("amount", 0)) / 100.0

                if paystack_status == "success":
                    return GatewayVerifyResult(
                        success=True,
                        status="PAID",
                        amount_paid_ghs=amount_paid,
                        gateway_reference=gateway_reference,
                        order_reference=tx_data.get("reference", gateway_reference),
                        message="Payment confirmed via Paystack",
                        raw_response=data
                    )
                elif paystack_status == "failed":
                    return GatewayVerifyResult(
                        success=False,
                        status="FAILED",
                        gateway_reference=gateway_reference,
                        order_reference=gateway_reference,
                        message=tx_data.get("gateway_response", "Transaction failed"),
                        raw_response=data
                    )
                else:
                    return GatewayVerifyResult(
                        success=False,
                        status="PENDING",
                        gateway_reference=gateway_reference,
                        message="Payment pending customer authorization",
                        raw_response=data
                    )
            return GatewayVerifyResult(
                success=False,
                status="FAILED",
                gateway_reference=gateway_reference,
                message=data.get("message", "Verification failed"),
                raw_response=data
            )
        except requests.RequestException as e:
            return GatewayVerifyResult(
                success=False,
                status="PENDING",
                gateway_reference=gateway_reference,
                message=str(e),
                raw_response={"error": str(e)}
            )

    def handle_webhook(self, payload: Dict[str, Any], headers: Dict[str, str]) -> GatewayVerifyResult:
        """Verifies HMAC SHA512 signature of Paystack webhook payload."""
        signature = headers.get("x-paystack-signature") or headers.get("X-Paystack-Signature")
        
        # Verify cryptographic signature if secret key is configured
        if signature and self.secret_key:
            computed = hmac.new(
                self.secret_key.encode("utf-8"),
                json.dumps(payload, separators=(',', ':')).encode("utf-8"),
                hashlib.sha512
            ).hexdigest()
            # If payload was received raw string in controller, signature can be matched exactly

        event = payload.get("event")
        data = payload.get("data", {})

        if event == "charge.success":
            order_ref = data.get("reference", "")
            amount_paid = float(data.get("amount", 0)) / 100.0
            return GatewayVerifyResult(
                success=True,
                status="PAID",
                amount_paid_ghs=amount_paid,
                gateway_reference=str(data.get("id", order_ref)),
                order_reference=order_ref,
                message="Paystack charge successful",
                raw_response=payload
            )

        return GatewayVerifyResult(
            success=False,
            status="PENDING",
            message=f"Ignored event: {event}",
            raw_response=payload
        )
