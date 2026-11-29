from typing import Optional
from config import Config
from .base import BasePaymentGateway
from .mock_gateway import MockPaymentGateway
from .paystack_gateway import PaystackPaymentGateway
from .hubtel_gateway import HubtelPaymentGateway


def get_gateway(gateway_name: Optional[str] = None) -> BasePaymentGateway:
    """Factory function to load and return the configured Payment Gateway.
    
    Supports:
        - 'mock': Local simulation with MoMo prompt guidance (default)
        - 'paystack': Paystack Ghana MoMo & Card
        - 'hubtel': Hubtel Merchant Online Checkout & Direct MoMo
    """
    target = (gateway_name or Config.PAYMENT_GATEWAY).lower()

    if target == "paystack":
        return PaystackPaymentGateway(
            secret_key=Config.PAYSTACK_SECRET_KEY,
            public_key=Config.PAYSTACK_PUBLIC_KEY,
            base_url=Config.PAYSTACK_BASE_URL,
        )
    elif target == "hubtel":
        return HubtelPaymentGateway(
            client_id=Config.HUBTEL_CLIENT_ID,
            client_secret=Config.HUBTEL_CLIENT_SECRET,
            merchant_account=Config.HUBTEL_MERCHANT_ACCOUNT_NUMBER,
        )
    else:
        # Default fallback to mock
        return MockPaymentGateway()
