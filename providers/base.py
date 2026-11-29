from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Optional, Dict, Any, List


@dataclass
class ProviderResult:
    """Standardized response from any data fulfillment provider."""
    success: bool
    reference: Optional[str] = None
    message: str = ""
    status: str = "PENDING"  # PENDING, COMPLETED, FAILED
    raw_response: Dict[str, Any] = field(default_factory=dict)


class BaseDataProvider(ABC):
    """Abstract Base Class for Data Bundle Fulfillment Providers in Ghana.
    
    Any new provider (e.g. Hubtel, Datamart, Emergent, SMSGH, direct Telco API)
    implements this interface, allowing 100% plug-and-play swapping.
    """

    @property
    @abstractmethod
    def name(self) -> str:
        """Unique identifier for this provider."""
        pass

    @abstractmethod
    def fetch_bundles(self, network_code: str) -> List[Dict[str, Any]]:
        """Fetch available data bundle plans and current prices from the provider endpoint.
        
        Args:
            network_code: 'mtn', 'telecel', or 'at'
            
        Returns:
            List of bundle dicts: [
                {
                    "code": str,
                    "name": str,
                    "data_amount_mb": int,
                    "validity": str,
                    "price_ghs": float,
                    "cost_ghs": float
                }, ...
            ]
        """
        pass

    @abstractmethod
    def fulfill_bundle(
        self,
        recipient_phone: str,
        network_code: str,
        bundle_code: str,
        amount_mb: int,
        order_reference: str
    ) -> ProviderResult:
        """Send data bundle credit directly to the recipient's phone number.
        
        Args:
            recipient_phone: 10-digit Ghana phone number (e.g. 0244123456)
            network_code: 'mtn', 'telecel', 'at'
            bundle_code: internal provider package identifier
            amount_mb: data amount in Megabytes
            order_reference: our internal order reference ID
            
        Returns:
            ProviderResult containing status and external tracking reference.
        """
        pass

    @abstractmethod
    def check_status(self, provider_reference: str) -> ProviderResult:
        """Query provider for the fulfillment status of an earlier request."""
        pass

    def get_account_balance(self) -> Dict[str, Any]:
        """Optional: Query wholesale provider wallet/float balance."""
        return {"balance_ghs": 0.0, "currency": "GHS", "status": "unsupported"}
