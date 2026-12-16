package application

import (
	"context"

	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
)

// The checkout repository port is split by capability so a future consumer can
// depend on only the operations it uses. CheckoutRepository remains the composite
// used by the existing service and keeps all current implementations compatible.

type ProductStore interface {
	GetProduct(context.Context, string) (commerce.Product, error)
}

type DiscountStore interface {
	ListDiscounts(context.Context, int, int, commerce.DiscountStatus, string) (commerce.DiscountPage, error)
	CreateDiscount(context.Context, string, commerce.DiscountWrite) (commerce.DiscountCode, error)
	UpdateDiscount(context.Context, string, string, int, commerce.DiscountWrite) (commerce.DiscountCode, error)
	PreviewDiscount(context.Context, string, string) (commerce.DiscountPreview, error)
}

type PaymentRequestStore interface {
	CreatePaymentRequest(context.Context, string, commerce.CheckoutCreate, commerce.CheckoutPolicy, commerce.RevenuePolicySnapshot) (commerce.PaymentRequest, error)
	ListUserPaymentRequests(context.Context, string, int, int) (commerce.PaymentRequestPage, error)
	ListAdminPaymentRequests(context.Context, int, int, commerce.PaymentStatus) (commerce.PaymentRequestPage, error)
	ReviewPaymentRequest(context.Context, string, string, commerce.PaymentReview) (commerce.PaymentRequest, error)
	ApplyProviderEvent(context.Context, string, commerce.ProviderEvent) (commerce.ProviderEventResult, error)
	PaymentRequestByProviderSession(context.Context, string, string) (commerce.PaymentRequest, error)
	RecordAdminReversal(context.Context, string, string, int, commerce.PaymentReversalRecord) (commerce.PaymentReversalResult, error)
	AttachProviderSession(context.Context, string, string, int, commerce.ProviderSession) (commerce.PaymentRequest, error)
	FailProviderSession(context.Context, string, string, int, string) (commerce.PaymentRequest, error)
}

type RevenueStore interface {
	ListRevenueEntries(context.Context, int, int, commerce.RevenueAllocationStatus, commerce.PayoutStatus) (commerce.RevenueEntryPage, error)
	AllocateRevenue(context.Context, string, string, commerce.RevenueAllocation) (commerce.RevenueEntry, error)
	MarkPayoutPaid(context.Context, string, string, commerce.PayoutMarkPaid) (commerce.RevenueEntry, error)
}

type CheckoutRepository interface {
	ProductStore
	DiscountStore
	PaymentRequestStore
	RevenueStore
}
