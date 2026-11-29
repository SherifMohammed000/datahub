from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Optional, Dict, Any


@dataclass
class GatewayInitResult:
    """Result of initializing payment via MoMo or Card."""
    success: bool
    gateway_reference: str
    payment_url: Optional[str] = None
    requires_redirect: bool = False
    instructions: str = "Please authorize the Mobile Money prompt on your phone."
    raw_response: Dict[str, Any] = field(default_factory=dict)


@dataclass
class GatewayVerifyResult:
    """Result of payment verification or webhook notification."""
    success: bool
    status: str  # 'PAID', 'PENDING', 'FAILED'
    amount_paid_ghs: float = 0.0
    gateway_reference: str = ""
    order_reference: str = ""
    customer_phone: Optional[str] = None
    message: str = ""
    raw_response: Dict[str, Any] = field(default_factory=dict)


class BasePaymentGateway(ABC):
    """Abstract Base Class for Payment Gateways in Ghana.
    
    Supports Mobile Money (MTN MoMo, Telecel Cash, AT Money) and Card payments.
    Implementations: MockPaymentGateway, PaystackPaymentGateway, HubtelPaymentGateway.
    """

    @property
    @abstractmethod
    def name(self) -> str:
        """Unique identifier for this gateway."""
        pass

    @abstractmethod
    def initialize_payment(
        self,
        order_reference: str,
        amount_ghs: float,
        customer_phone: str,
        network_code: str,
        callback_url: str
    ) -> GatewayInitResult:
        """Initiate payment via MoMo prompt or checkout link.
        
        Args:
            order_reference: internal unique order reference
            amount_ghs: total price in Ghana Cedis
            customer_phone: Ghanaian phone number paying (MoMo wallet)
            network_code: 'mtn', 'telecel', or 'at'
            callback_url: redirect/webhook URL upon completion
        """
        pass

    @abstractmethod
    def verify_payment(self, gateway_reference: str) -> GatewayVerifyResult:
        """Query payment status using the gateway transaction reference."""
        pass

    @abstractmethod
    def handle_webhook(self, payload: Dict[str, Any], headers: Dict[str, str]) -> GatewayVerifyResult:
        """Process incoming webhook notification from the payment gateway."""
        pass
