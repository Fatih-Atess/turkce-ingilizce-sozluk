# One map drives both identities. for_each creates one copy of a resource per entry.
locals {
  gha_identities = {
    plan  = "${var.github_subject_base}:pull_request"
    apply = "${var.github_subject_base}:ref:refs/heads/main"
  }
}

# ---------- Azure / Entra ----------
resource "azuread_application" "gha" {
  for_each     = local.gha_identities
  display_name = "gha-sozluk-${each.key}" # each.key = "plan" or "apply"
}

resource "azuread_service_principal" "gha" {
  for_each  = local.gha_identities
  client_id = azuread_application.gha[each.key].client_id
}

resource "azuread_application_federated_identity_credential" "gha" {
  for_each       = local.gha_identities
  application_id = azuread_application.gha[each.key].id
  display_name   = "github-${each.key}"
  issuer         = "https://token.actions.githubusercontent.com"
  audiences      = ["api://AzureADTokenExchange"]
  subject        = each.value # the trust rule
}

# plan: read everything in the subscription
resource "azurerm_role_assignment" "plan_reader" {
  scope                = "/subscriptions/${var.azure_subscription_id}"
  role_definition_name = "Reader"
  principal_id         = azuread_service_principal.gha["plan"].object_id
  principal_type       = "ServicePrincipal"
}

# apply: create resources, and grant roles (later the API needs roles on Key Vault etc.)
resource "azurerm_role_assignment" "apply_contributor" {
  scope                = "/subscriptions/${var.azure_subscription_id}"
  role_definition_name = "Contributor"
  principal_id         = azuread_service_principal.gha["apply"].object_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "apply_rbac_admin" {
  scope                = "/subscriptions/${var.azure_subscription_id}"
  role_definition_name = "Role Based Access Control Administrator"
  principal_id         = azuread_service_principal.gha["apply"].object_id
  principal_type       = "ServicePrincipal"
}

# both: read/write state (plan needs it for the lock)
resource "azurerm_role_assignment" "gha_state" {
  for_each             = local.gha_identities
  scope                = azurerm_storage_account.tfstate.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azuread_service_principal.gha[each.key].object_id
  principal_type       = "ServicePrincipal"
}

# ---------- AWS ----------
resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"] # the expected audience
}

# Trust policy = WHO may assume the role, and under which conditions
data "aws_iam_policy_document" "gha_trust" {
  for_each = local.gha_identities
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = [each.value]
    }
  }
}

resource "aws_iam_role" "gha" {
  for_each           = local.gha_identities
  name               = "gha-sozluk-${each.key}"
  assume_role_policy = data.aws_iam_policy_document.gha_trust[each.key].json
}

# Permission policies = WHAT the role may do
resource "aws_iam_role_policy_attachment" "plan_readonly" {
  role       = aws_iam_role.gha["plan"].name
  policy_arn = "arn:aws:iam::aws:policy/ReadOnlyAccess"
}

resource "aws_iam_role_policy_attachment" "apply_admin" {
  role       = aws_iam_role.gha["apply"].name
  policy_arn = "arn:aws:iam::aws:policy/AdministratorAccess"
}

data "aws_iam_policy_document" "plan_lock" {
  statement {
    actions   = ["s3:PutObject", "s3:DeleteObject"]
    resources = ["${aws_s3_bucket.tfstate.arn}/*.tflock"] # lock files only
  }
}

resource "aws_iam_role_policy" "plan_lock" {
  name   = "state-lock-only"
  role   = aws_iam_role.gha["plan"].id
  policy = data.aws_iam_policy_document.plan_lock.json
}