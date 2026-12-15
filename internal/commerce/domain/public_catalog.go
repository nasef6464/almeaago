package domain

// PublicProduct is a storefront projection. Package grants, internal codes,
// revisions, entitlements and operational metadata never leave this boundary.
type PublicProduct struct {
	ContentTypes     []ContentType `json:"contentTypes,omitempty"`
	ID               string        `json:"id"`
	ProductType      ProductType   `json:"productType"`
	Name             string        `json:"name"`
	Description      string        `json:"description"`
	PriceMinor       int64         `json:"priceMinor"`
	Currency         string        `json:"currency"`
	PublicMembership bool          `json:"publicMembership"`
	ValidityDays     *int          `json:"validityDays,omitempty"`
}
type PublicCatalogPage struct {
	Items   []PublicProduct `json:"items"`
	Page    int             `json:"page"`
	Limit   int             `json:"limit"`
	HasMore bool            `json:"hasMore"`
}

type PublicMembershipOffer struct {
	ID           string        `json:"id"`
	Name         string        `json:"name"`
	Description  string        `json:"description"`
	PriceMinor   int64         `json:"priceMinor"`
	Currency     string        `json:"currency"`
	TierID       string        `json:"tierId"`
	BillingCycle string        `json:"billingCycle"`
	ValidityDays *int          `json:"validityDays,omitempty"`
	ContentTypes []ContentType `json:"contentTypes,omitempty"`
}

type MembershipCatalogResponse struct {
	Items []PublicMembershipOffer `json:"items"`
}

type StudentAccessSummary struct {
	ActiveTierID       string   `json:"activeTierId"`
	ValidUntil         string   `json:"validUntil,omitempty"`
	AllowedPaths       []string `json:"allowedPaths"`
	SchoolName         string   `json:"schoolName,omitempty"`
	SchoolAllowedPaths []string `json:"schoolAllowedPaths"`
}
