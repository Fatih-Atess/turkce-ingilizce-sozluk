# Sözlük: Türkçe–İngilizce Dictionary on Azure + AWS

A small Turkish–English online dictionary, built as a **multi-cloud** term project.
Anyone can search; signed-in users keep favorites; contributors upload CSV word
lists that are processed by an event-driven function on AWS and saved on Azure.

- **Live site:** https://ambitious-forest-03d9c720f.8.azurestaticapps.net
- **Demo video (max 10 min):** https://drive.google.com/file/d/1eaSnqA1OsXDECBIkSFxhnYZGrIs6dpsA/view?usp=sharing
- **Author:** Fatih Ateş (individual project; all work by the author)

---

## 1. Architecture

```mermaid
flowchart LR
    U["User's browser<br/>React + MSAL + GA4"]

    subgraph AZ["Microsoft Azure"]
        SWA["Static Web Apps<br/>front end (CDN)"]
        API["Container Apps<br/>Fastify API (Node 22)<br/>scale to zero"]
        SQL[("Azure SQL<br/>free offer, serverless")]
        KV["Key Vault<br/>AWS signing key"]
        ENTRA["Entra ID<br/>sign-in + app roles"]
    end

    subgraph AWS["Amazon Web Services"]
        S3[("S3 private bucket<br/>uploads/ + reports/")]
        L["Lambda importer<br/>Node 22"]
        SM["Secrets Manager<br/>Lambda's Entra secret"]
    end

    GH["GitHub Actions<br/>OIDC, no stored keys"]
    GA["Google Analytics 4"]

    U -->|loads site| SWA
    U -->|"search, favorites, imports<br/>(Bearer token)"| API
    U -->|sign in| ENTRA
    U -->|"PUT file with<br/>pre-signed URL"| S3
    U -->|custom events| GA
    API --> SQL
    API -->|managed identity| KV
    S3 -->|ObjectCreated event| L
    L -->|reads secret| SM
    L -->|"app token (client credentials)"| ENTRA
    L -->|"POST /internal/imports/:id/result"| API
    GH -->|terraform apply, deploy| AZ
    GH -->|terraform apply| AWS
```

**The cross-cloud flow (word-list import):**
1. A user with the `Contributor` role clicks *Upload*. The **API (Azure)** checks the
   Entra token and role, records the import in **Azure SQL**, and returns a
   5-minute **pre-signed S3 URL** (signed with an AWS key read from **Key Vault**).
2. The browser uploads the CSV **directly to the private S3 bucket (AWS)**.
3. S3 fires an **`ObjectCreated` event**, which invokes the **Lambda**.
4. The Lambda validates the rows, writes a **report file** to `reports/`, gets an
   **Entra application token** using credentials from **Secrets Manager**, and
   sends the valid words to the API's internal endpoint.
5. The API verifies the app token (`Importer.Write` role), skips duplicates,
   saves the words, and marks the import done. The browser shows the result.

## 2. Which component runs where, and why

| Component | Cloud / service | Why there |
|---|---|---|
| Web interface | **Azure** Static Web Apps (Free) | Free global CDN with HTTPS; deployed from GitHub Actions |
| Backend API | **Azure** Container Apps (consumption) | Same cloud as the database and Entra ID; scales to zero; monthly free grant |
| Database | **Azure** SQL Database, free offer | Real relational DB at no cost; passwordless login with a managed identity |
| Authentication | **Microsoft Entra ID** | Required; users sign in with MSAL, the API validates the JWT itself |
| Secrets (Azure side) | **Azure** Key Vault | Holds the AWS signing key; read only by the API's managed identity |
| Object storage | **AWS** S3 (private) | Simplest, best-known upload → event pattern |
| Event-driven function | **AWS** Lambda (S3 trigger) | Runs only when a file arrives; pay per use |
| Secrets (AWS side) | **AWS** Secrets Manager | Holds the Lambda's Entra client secret; read only by the Lambda's role |
| Analytics | **Google Analytics 4** | Required; custom events from the front end |
| IaC | **Terraform** (3 stacks, remote state) | Everything is code, reviewed in PRs |
| CI/CD | **GitHub Actions** + OIDC | Plan on PR, deploy on merge, no cloud keys in GitHub |

**Regions:** API, Key Vault, Container Apps → Germany West Central · Azure SQL →
Sweden Central · Static Web Apps → East US 2 (content is served from a global CDN) ·
AWS → eu-central-1 (Frankfurt). Some regions were closed to new subscriptions for
SQL and Static Web Apps, so those two moved (see section 6).

## 3. Repository layout

```
api/                 Fastify API (TypeScript) + Dockerfile + tests
frontend/            React + Vite front end (MSAL sign-in, GA4)
functions/importer/  AWS Lambda (TypeScript, bundled with esbuild) + tests
db/migrations/       SQL schema (applied by the API at startup)
db/seed/             starter words + sample-import.csv for the demo
infra/bootstrap/     state storage, GitHub OIDC trust, Entra apps, importer secret
infra/aws/           S3, Lambda, IAM, upload signer
infra/azure/         SQL, Container App, Static Web App, Key Vault
.github/workflows/   pr.yml (checks + plan), deploy.yml (apply + deploy)
```

## 4. Security design

- **No secrets in code, repo or plain app settings.**
  - Database: **no password exists**. Azure SQL is Entra-only; the API logs in with
    its user-assigned managed identity.
  - AWS signing key: in **Key Vault**; the Container App references it
    (`key_vault_secret_id`) and fetches it with the managed identity.
  - Lambda's Entra secret: in **Secrets Manager**; the Lambda only knows its ARN.
  - CI/CD: **OIDC**. GitHub issues a short-lived token per run; Azure (federated
    credential) and AWS (IAM OIDC provider) trust it only for this repository.
    The subject includes GitHub's immutable owner/repo IDs.
- **Least privilege.** Separate *plan* (read-only, PRs) and *apply* (main only)
  identities on both clouds; the Lambda may only read `uploads/*`, write
  `reports/*` and read its own secret; the URL signer may only write `uploads/*`;
  the pipeline may write Key Vault secrets, the API may only read them.
- **Token validation in the API** (`api/src/auth.ts`): signature (Entra's public
  keys), issuer (our tenant), audience (our API), expiry, and the `access_as_user`
  scope for users, or the `Importer.Write` role (and no scope) for the Lambda.
  Proven by automated tests with forged, expired, wrong-tenant and wrong-audience
  tokens (`api/test/auth.test.ts`).
- **Private storage:** the S3 bucket blocks all public access; state buckets too.
- **SQL injection:** every query uses parameters; LIKE wildcards are escaped.

## 5. How to deploy

**Prerequisites:** Azure subscription, AWS account, GitHub repo; Terraform ≥ 1.10,
Azure CLI, AWS CLI, GitHub CLI, Node 22+, Docker. Budget alerts created first.

1. **Log in:** `az login`, `aws configure`, `gh auth login`.
2. **Register Azure resource providers (once):**
   `az provider register --namespace Microsoft.App` (also `Microsoft.Sql`,
   `Microsoft.Web`, `Microsoft.ManagedIdentity`, `Microsoft.KeyVault`).
3. **Bootstrap (from the laptop, once):**
   ```powershell
   cd infra/bootstrap
   $env:TF_VAR_azure_subscription_id = az account show --query id -o tsv
   terraform init; terraform apply
   ```
   Creates the remote-state storage (S3 + Azure Storage), the GitHub OIDC trust
   with plan/apply identities, the Entra app registrations and the importer secret.
4. **GitHub variables** (identifiers, not secrets), from `terraform output`:
   `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_PLAN_CLIENT_ID`,
   `AZURE_APPLY_CLIENT_ID`, `AWS_PLAN_ROLE_ARN`, `AWS_APPLY_ROLE_ARN`
   (`gh variable set NAME --body VALUE`).
5. **Open a pull request** → `pr.yml` runs tests (API, Lambda, front-end build) and
   `terraform plan` for both stacks. **Merge** → `deploy.yml` builds and pushes the
   API image, applies AWS then Azure, and uploads the front end.
6. After the first image push, make the `sozluk-api` package on GHCR **public**.

**Local development:** `api/.env` and `frontend/.env.local` from the `.env.example`
files; `docker compose up -d` in `api/` starts SQL Server; `npm run db:migrate`,
`npm run db:seed`, `npm run dev` in `api/` and `frontend/`.

**Tear down:** see section 8.

## 6. Resources created by hand (and why)

| Resource / action | Cloud | Why not Terraform |
|---|---|---|
| Monthly budget alert ($5) | AWS | Must exist before any infrastructure is built |
| Monthly budget alert ($5) | Azure | Same |
| IAM user `admin-cli` (local CLI only) | AWS | Bootstraps Terraform on the developer machine; CI uses OIDC |
| `infra/bootstrap` applied from the laptop | Both | Creates the state storage and the pipeline's own access (chicken-and-egg), and Entra apps, which need directory-admin rights we do not give CI |
| Resource provider registrations | Azure | The read-only plan identity cannot register providers; done once with `az provider register` |
| GHCR package visibility → public | GitHub | No API to change it; the image contains no secrets |
| GA4 property + web data stream | Google | Not part of the two clouds; created in the GA4 console |
| Deleted an orphaned SQL server | Azure | A create in a region closed to new subscriptions failed half-way and was not in Terraform state |
| Renamed the SQL server (`sql-sozluk-se-…`) | Azure | The failed create left a hidden name reservation |

## 7. Cost

**Estimate: about USD 0–1 per month**, within free tiers and the free-trial credit.

| Service | Pricing basis | Expected |
|---|---|---|
| Static Web Apps | Free plan | $0 |
| Container Apps | 180k vCPU-s + 2M requests/month free; scales to zero | $0 |
| Azure SQL | Free offer (100k vCore-s, 32 GB/month), auto-pause when exhausted | $0 |
| Key Vault | per 10k operations | < $0.05 |
| Storage (state) | LRS, a few KB | < $0.01 |
| S3, Lambda | always-free monthly quotas | $0 |
| Secrets Manager | $0.40 per secret per month (prorated) | ≈ $0.40 |
| CloudWatch Logs | 7-day retention, tiny volume | $0 |

**Actual cost:** _<insert screenshots: Azure Cost Management → Cost analysis, and AWS Billing → Bills>_

`docs/cost-azure.png`, `docs/cost-aws.png`

## 8. Tear down

Run after recording the demo (reverse order of creation):

```powershell
$env:ARM_SUBSCRIPTION_ID = az account show --query id -o tsv
$env:TF_VAR_api_image = "unused-for-destroy"
terraform -chdir=infra/azure init; terraform -chdir=infra/azure destroy
cd functions/importer; npm ci; npm run build; cd ../..
terraform -chdir=infra/aws init;   terraform -chdir=infra/aws destroy
```
The bootstrap stack (state storage, OIDC, Entra apps) is protected with
`prevent_destroy`; it costs almost nothing and is removed last, by hand, after grading.

## 9. Analytics (GA4)

The gtag.js snippet is in `frontend/index.html`; custom events are sent from
`frontend/src/analytics.ts`:

| Event | When | Parameters |
|---|---|---|
| `search_word` | a search returns | `search_term`, `direction`, `results` |
| `add_favorite` / `remove_favorite` | star clicked | `entry_id` |
| `upload_wordlist` | an import finishes | `rows_ok`, `rows_failed` |
| `login` (GA4 recommended name) | sign-in succeeds | `method` |

No personal data (names, emails, user ids) is sent to analytics.

## 10. What I would improve

- Narrower permissions for the *apply* identities (today Contributor / AdministratorAccess).
- Replace the AWS signing key in Key Vault with key-less federation (Azure managed
  identity → AWS `AssumeRoleWithWebIdentity`).
- A separate identity for database migrations; the API would only read/write data.
- Private networking (VNet + private endpoints) instead of "Allow Azure services" on SQL.
- A cookie-consent banner before loading GA4 (KVKK / GDPR).
- Presigned **POST** with a size limit instead of PUT (today the Lambda rejects files > 1 MB).

## 11. Contribution

Individual project: architecture, application code, Terraform, CI/CD, testing and
documentation by **Fatih Ateş**. The commit and pull-request history shows the work.

## Data attribution

Starter word list written for this project. If extended with Wiktionary data,
it is licensed CC BY-SA and must be credited here.
