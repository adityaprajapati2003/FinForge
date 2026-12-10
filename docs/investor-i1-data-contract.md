# Investor I-1 data contract

## Consent

Investor registration must submit `account_storage=true` and one explicit boolean each for
`investor_matching`, `investor_discovery`, and `company_data_storage`. The latter three are
optional and are not granted by default. `investor_profile_sharing` is a separate optional
choice for showing limited name, organization, and preference details to compatible founders;
it is not implied by permission to browse startups. `product_updates` is optional. Missing historical
consent remains off. `GET /api/v1/consents` is read-only; `POST /api/v1/consents` records a
choice and `DELETE /api/v1/consents/{purpose}` records revocation.

## Money

Stored and processed monetary values use INR and PostgreSQL `NUMERIC(20, 2)`. Input APIs may
specify `INR`, `INR_THOUSAND`, `INR_LAKH`, or `INR_CRORE`; the canonical conversion factors
are 1, 1,000, 100,000, and 10,000,000 respectively. Investor ticket preferences default to
INR; the existing founder raise form is denominated in INR crore. Startup discovery filters
`min_raise` and `max_raise`, startup responses, transaction amounts, valuations, and preference
responses use INR. No currency exchange is performed.

Legacy startup raises had no stored unit metadata. Migration `0006_inr_decimal_units` preserves
their original numeric value and marks their unit `REVIEW_REQUIRED`, while clearing the
canonical raise field. Such a value is excluded from ticket matching and public display until
the founder confirms it by saving the startup with an explicit unit. Legacy investor ticket
preferences were labeled INR in the existing UI and remain INR.

## Discovery

`GET /api/v1/startups/discover` requires investor authentication and active
`investor_discovery` consent. Optional filters are `q`, `sector`/`subsector`, `stage`,
`geography`, `min_raise`, `max_raise`, `page`, `page_size` (maximum 100), and `sort` (`name`,
`raise_asc`, `raise_desc`). The response contains `results`, `total`, `page`, `page_size`,
`total_pages`, and `currency: "INR"`. Only public startups with founder `profile_discovery`
consent are eligible. Compatibility is optional and separate from general discovery.

## Portfolio

Transactions, valuations, watchlist items, pipeline stages, and activity are private to the
authenticated investor. Portfolio returns use only that investor's INR transactions and
reported valuations. Company operating revenue is never used as investment capital or as
portfolio return. Unvalued holdings keep valuation-based metrics unavailable.
