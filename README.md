# Türkçe–İngilizce Sözlük (multi-cloud term project)

Turkish–English online dictionary running on Azure + AWS.

## Manually created resources
| Resource | Cloud | Why not Terraform |
|---|---|---|
| Monthly budget alert ($5) | AWS | Must exist before any infrastructure is built |
| Monthly budget alert ($5) | Azure | Same |
| IAM user `admin-cli` (local CLI only) | AWS | Bootstraps Terraform on the developer machine; CI uses OIDC |
