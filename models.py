from datetime import datetime, timezone
import uuid
from extensions import db


def generate_reference(prefix="ORD"):
    """Generate a unique human-friendly order reference (e.g. ORD-GH-A1B2C3D4)."""
    random_part = uuid.uuid4().hex[:8].upper()
    return f"{prefix}-GH-{random_part}"


class Network(db.Model):
    """Telecommunications network in Ghana (MTN, Telecel, AT)."""
    __tablename__ = "networks"

    id = db.Column(db.Integer, primary_key=True)
    code = db.Column(db.String(20), unique=True, nullable=False, index=True)  # 'mtn', 'telecel', 'at'
    name = db.Column(db.String(80), nullable=False)  # 'MTN Ghana', 'Telecel Ghana', 'AT Ghana'
    tagline = db.Column(db.String(120), nullable=True)  # 'Everywhere you go', etc.
    primary_color = db.Column(db.String(20), default="#FFCC00")
    secondary_color = db.Column(db.String(20), default="#000000")
    logo_svg = db.Column(db.Text, nullable=True)
    prefixes = db.Column(db.String(200), default="")  # comma-separated prefixes e.g. "024,054,055,059"
    is_active = db.Column(db.Boolean, default=True)
    display_order = db.Column(db.Integer, default=0)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    bundles = db.relationship("Bundle", back_populates="network", cascade="all, delete-orphan", lazy="dynamic")

    def to_dict(self):
        return {
            "id": self.id,
            "code": self.code,
            "name": self.name,
            "tagline": self.tagline,
            "primary_color": self.primary_color,
            "secondary_color": self.secondary_color,
            "prefixes": [p.strip() for p in self.prefixes.split(",") if p.strip()],
            "is_active": self.is_active,
            "display_order": self.display_order,
        }


class Bundle(db.Model):
    """Data bundle package for a network."""
    __tablename__ = "bundles"

    id = db.Column(db.Integer, primary_key=True)
    network_id = db.Column(db.Integer, db.ForeignKey("networks.id"), nullable=False, index=True)
    code = db.Column(db.String(50), nullable=False)  # e.g., 'MTN-1GB-NOEXP', 'TC-5GB-30D'
    name = db.Column(db.String(100), nullable=False)  # '1.0 GB Non-Expiry'
    data_amount_mb = db.Column(db.Integer, nullable=False)  # in Megabytes
    validity_type = db.Column(db.String(50), default="Non-Expiry")  # 'Non-Expiry', '30 Days', '7 Days'
    price_ghs = db.Column(db.Numeric(10, 2), nullable=False)  # Retail price to customer
    cost_ghs = db.Column(db.Numeric(10, 2), nullable=True)   # Wholesale cost from provider
    is_popular = db.Column(db.Boolean, default=False)
    is_active = db.Column(db.Boolean, default=True)
    display_order = db.Column(db.Integer, default=0)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    network = db.relationship("Network", back_populates="bundles")

    def to_dict(self):
        # Format data volume neatly: MB or GB
        if self.data_amount_mb >= 1024:
            volume_label = f"{self.data_amount_mb / 1024:.1f}".rstrip("0").rstrip(".") + " GB"
        else:
            volume_label = f"{self.data_amount_mb} MB"

        return {
            "id": self.id,
            "network_code": self.network.code if self.network else None,
            "code": self.code,
            "name": self.name,
            "volume_label": volume_label,
            "data_amount_mb": self.data_amount_mb,
            "validity": self.validity_type,
            "price_ghs": float(self.price_ghs),
            "price_formatted": f"GH₵ {float(self.price_ghs):.2f}",
            "is_popular": self.is_popular,
            "is_active": self.is_active,
        }


class Order(db.Model):
    """Customer purchase order for a data bundle."""
    __tablename__ = "orders"

    STATUS_PENDING = "PENDING"          # Created, awaiting payment
    STATUS_PAID = "PAID"                # Payment received from customer
    STATUS_PROCESSING = "PROCESSING"    # Sent to data provider for fulfillment
    STATUS_COMPLETED = "COMPLETED"      # Data delivered to recipient phone
    STATUS_FAILED = "FAILED"            # Payment or delivery failed
    STATUS_REFUNDED = "REFUNDED"        # Refunded if fulfillment permanently failed

    id = db.Column(db.Integer, primary_key=True)
    reference = db.Column(db.String(40), unique=True, nullable=False, index=True, default=generate_reference)
    
    # Customer and recipient details
    customer_phone = db.Column(db.String(20), nullable=False)  # Phone paying via MoMo
    recipient_phone = db.Column(db.String(20), nullable=False) # Phone receiving data
    network_id = db.Column(db.Integer, db.ForeignKey("networks.id"), nullable=False)
    bundle_id = db.Column(db.Integer, db.ForeignKey("bundles.id"), nullable=False)
    
    # Financial details
    amount_ghs = db.Column(db.Numeric(10, 2), nullable=False)
    
    # Status
    status = db.Column(db.String(20), default=STATUS_PENDING, nullable=False, index=True)
    
    # Gateway information (swappable)
    payment_gateway = db.Column(db.String(40), default="mock")
    gateway_reference = db.Column(db.String(100), nullable=True)
    paid_at = db.Column(db.DateTime, nullable=True)
    
    # Provider information (swappable)
    data_provider = db.Column(db.String(40), default="mock")
    provider_reference = db.Column(db.String(100), nullable=True)
    fulfilled_at = db.Column(db.DateTime, nullable=True)
    
    failure_reason = db.Column(db.String(255), nullable=True)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc), index=True)
    updated_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    # Relationships
    network = db.relationship("Network")
    bundle = db.relationship("Bundle")
    logs = db.relationship("AuditLog", back_populates="order", cascade="all, delete-orphan", lazy="dynamic")

    def to_dict(self):
        return {
            "id": self.id,
            "reference": self.reference,
            "customer_phone": self.customer_phone,
            "recipient_phone": self.recipient_phone,
            "network_code": self.network.code if self.network else None,
            "network_name": self.network.name if self.network else None,
            "bundle_name": self.bundle.name if self.bundle else None,
            "data_amount_mb": self.bundle.data_amount_mb if self.bundle else None,
            "amount_ghs": float(self.amount_ghs),
            "amount_formatted": f"GH₵ {float(self.amount_ghs):.2f}",
            "status": self.status,
            "payment_gateway": self.payment_gateway,
            "gateway_reference": self.gateway_reference,
            "data_provider": self.data_provider,
            "provider_reference": self.provider_reference,
            "failure_reason": self.failure_reason,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "paid_at": self.paid_at.isoformat() if self.paid_at else None,
            "fulfilled_at": self.fulfilled_at.isoformat() if self.fulfilled_at else None,
        }


class AuditLog(db.Model):
    """Audit trail for state transitions and external API calls."""
    __tablename__ = "audit_logs"

    id = db.Column(db.Integer, primary_key=True)
    order_id = db.Column(db.Integer, db.ForeignKey("orders.id"), nullable=False, index=True)
    event = db.Column(db.String(50), nullable=False)  # e.g., 'PAYMENT_INITIATED', 'FULFILLMENT_SUCCESS'
    details = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    order = db.relationship("Order", back_populates="logs")
