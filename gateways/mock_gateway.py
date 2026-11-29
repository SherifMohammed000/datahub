import uuid
from typing import Dict, Any
from .base import BasePaymentGateway, GatewayInitResult, GatewayVerifyResult


class MockPaymentGateway(BasePaymentGateway):
    """Mock Payment Gateway simulating Ghana Mobile Money (MoMo).
    
    Provides simulated USSD push prompts, instant approvals, and failure
    testing without requiring live Paystack or Hubtel keys.
    """

    @property
    def name(self) -> str:
        return "mock"

    def initialize_payment(
        self,
        order_reference: str,
        amount_ghs: float,
        customer_phone: str,
        network_code: str,
        callback_url: str
    ) -> GatewayInitResult:
        gateway_ref = f"MOCK-MOMO-{uuid.uuid4().hex[:8].upper()}"

        instructions_map = {
            "mtn": f"A MoMo prompt of GH₵ {amount_ghs:.2f} has been sent to {customer_phone}. Enter your PIN to approve. (If no prompt appears, dial *170# -> My Wallet -> My Approvals).",
            "telecel": f"A Telecel Cash prompt of GH₵ {amount_ghs:.2f} has been sent to {customer_phone}. Enter your PIN to approve on your phone.",
            "at": f"An AT Money prompt of GH₵ {amount_ghs:.2f} has been sent to {customer_phone}. Enter your AT PIN to approve.",
        }

        instructions = instructions_map.get(
            network_code.lower(),
            f"Please approve the GH₵ {amount_ghs:.2f} Mobile Money prompt on {customer_phone}."
        )

        return GatewayInitResult(
            success=True,
            gateway_reference=gateway_ref,
            payment_url=None,  # No redirect needed; simulated USSD push on handset
            requires_redirect=False,
            instructions=instructions,
            raw_response={
                "order_reference": order_reference,
                "amount_ghs": amount_ghs,
                "customer_phone": customer_phone,
                "gateway_ref": gateway_ref,
                "channel": f"{network_code}_momo"
            }
        )

    def verify_payment(self, gateway_reference: str) -> GatewayVerifyResult:
        # Simulate payment failure if reference contains 'FAIL'
        if "FAIL" in gateway_reference:
            return GatewayVerifyResult(
                success=False,
                status="FAILED",
                gateway_reference=gateway_reference,
                message="Simulated: Mobile Money transaction cancelled by user or insufficient wallet funds."
            )

        return GatewayVerifyResult(
            success=True,
            status="PAID",
            gateway_reference=gateway_reference,
            amount_paid_ghs=0.0,
            message="Payment verified successfully via Mock MoMo."
        )

    def handle_webhook(self, payload: Dict[str, Any], headers: Dict[str, str]) -> GatewayVerifyResult:
        gateway_ref = payload.get("gateway_reference", "MOCK-MOMO-WEBHOOK")
        order_ref = payload.get("order_reference", "")
        status = payload.get("status", "PAID")

        return GatewayVerifyResult(
            success=(status == "PAID"),
            status=status,
            gateway_reference=gateway_ref,
            order_reference=order_ref,
            amount_paid_ghs=float(payload.get("amount_ghs", 0.0)),
            message="Mock webhook processed"
        )
