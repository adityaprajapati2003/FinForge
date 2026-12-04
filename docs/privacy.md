# Privacy and data rights

The platform records purpose-specific consent for account storage, profile storage, public profile discovery, model scoring, investor matching, and document storage. Processing endpoints enforce the relevant purpose consent; withdrawal records a new consent state and stops future processing that depends on that purpose. Access tokens and private profile content are not included in public responses.

Users can request a JSON export of relational records, document-store artifacts, and stored files, or request account erasure across those stores. These operations are not cross-database atomic: an incomplete operation returns an error and should be retried/reconciled. `RETENTION_DAYS` is a configured target; automated scheduled retention cleanup still needs implementation.

This implementation is not legal advice and is not a compliance certification. Legal review is required before real-world use, including review of purposes, notices, legal basis, retention, user rights, vendor/data-transfer practices, and operational procedures under India’s Digital Personal Data Protection Act, 2023.
