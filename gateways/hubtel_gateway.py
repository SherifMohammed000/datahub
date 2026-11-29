import base64
import requests
from typing import Dict, Any
from .base import BasePaymentGateway, GatewayInitResult, GatewayVerifyResult


class HubtelPaymentGateway(BasePaymentGateway):
    """Hubtel Ghana Merchant Payment Gateway.
    
    Supports Hubtel Direct Receive Mobile Money & Hosted Checkout.
    """

    def __init__(self, client_id: str, client_secret: str, merchant_account: str):
        self.client_id = client_id
        self.client_secret = client_secret
        self.merchant_account = merchant_account
        self.base_url = "https://api-checkout.hubtel.com/v2"

    @property
    def name(self) -> str:
        return "hubtel"

    def _headers(self) -> Dict[str, str]:
        auth = f"{self.client_id}:{self.client_secret}"
        encoded = base64.b64encode(auth.encode()).decode()
        return {
            "Authorization": f"Basic {encoded}",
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
        payload = {
            "totalAmount": amount_ghs,
            "description": f"Data Bundle purchase {order_reference}",
            "callbackUrl": callback_url,
            "returnUrl": callback_url,
            "cancellationUrl": callback_url,
            "clientReference": order_reference,
        }

        try:
            url = f"{self.base_url}/merchantaccount/merchants/{self.merchant_account}/onlinecheckout/items/initiate"
            res = requests.post(url, json=payload, headers=self._headers(), timeout=12)
            data = res.json()

            if res.status_code == 200 and data.get("status") == "Success":
                checkout_url = data.get("data", {}).get("checkoutUrl")
                token = data.get("data", {}).get("checkoutId")
                return GatewayInitResult(
                    success=True,
                    gateway_reference=token or order_reference,
                    payment_url=checkout_url,
                    requires_redirect=True,
                    instructions="Redirecting to Hubtel Payment Checkout...",
                    raw_response=data
                )
            else:
                return GatewayInitResult(
                    success=False,
                    gateway_reference=order_reference,
                    instructions=data.get("message", "Hubtel checkout initialization failed"),
                    raw_response=data
                )
        except requests.RequestException as e:
            return GatewayInitResult(
                success=False,
                gateway_reference=order_reference,
                instructions=f"Hubtel connection error: {str(e)}",
                raw_response={"error": str(e)}
            )

    def verify_payment(self, gateway_reference: str) -> GatewayVerifyResult:
        try:
            url = f"{self.base_url}/merchantaccount/merchants/{self.merchant_account}/transactions/{gateway_reference}/status"
            res = requests.get(url, headers=self._headers(), timeout=10)
            data = res.json()

            status = data.get("data", {}).get("status")
            if status == "Paid":
                return GatewayVerifyResult(
                    success=True,
                    status="PAID",
                    gateway_reference=gateway_reference,
                    message="Hubtel transaction paid successfully",
                    raw_response=data
                )
            return GatewayVerifyResult(
                success=False,
                status="PENDING" if status == "Pending" else "FAILED",
                gateway_reference=gateway_reference,
                message=data.get("message", "Payment pending"),
                raw_response=data
            )
        except Exception as e:
            return GatewayVerifyResult(
                success=False,
                status="PENDING",
                gateway_reference=gateway_reference,
                message=str(e),
                raw_response={"error": str(e)}
            )

    def handle_webhook(self, payload: Dict[str, Any], headers: Dict[str, str]) -> GatewayVerifyResult:
        data = payload.get("data", {})
        status = data.get("status")
        order_ref = data.get("clientReference", "")
        gateway_ref = data.get("transactionId", "")

        return GatewayVerifyResult(
            success=(status == "Success"),
            status="PAID" if status == "Success" else "FAILED",
            amount_paid_ghs=float(data.get("amount", 0)),
            gateway_reference=str(gateway_ref),
            order_reference=order_ref,
            message="Hubtel webhook parsed",
            raw_response=payload
        )
