from typing import Optional
from config import Config
from .base import BaseDataProvider
from .mock_provider import MockDataProvider
from .hubtel_provider import HubtelDataProvider
from .generic_provider import GenericApiDataProvider

_providers = {}


def get_provider(provider_name: Optional[str] = None) -> BaseDataProvider:
    """Factory function to load and return the configured Data Provider.
    
    Supports:
        - 'mock': Local simulation with Ghana Telco bundles (default)
        - 'hubtel': Hubtel Ghana Data Topup API
        - 'generic': Custom REST API provider adapter
    """
    target = (provider_name or Config.DATA_PROVIDER).lower()

    if target == "hubtel":
        return HubtelDataProvider(
            client_id=Config.HUBTEL_CLIENT_ID,
            client_secret=Config.HUBTEL_CLIENT_SECRET,
            account_number=Config.HUBTEL_MERCHANT_ACCOUNT_NUMBER,
        )
    elif target == "generic":
        return GenericApiDataProvider(
            api_url=Config.GENERIC_PROVIDER_URL,
            api_key=Config.GENERIC_PROVIDER_API_KEY,
        )
    else:
        # Default fallback to mock
        return MockDataProvider()
