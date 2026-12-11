# Azure Key Vault: the Azure-side vault. It holds the AWS access key the API
# uses to sign upload URLs. The API reads it through its managed identity.

data "terraform_remote_state" "aws" {
  backend = "s3"
  config = {
    bucket = "sozluk-tfstate-986293906654"
    key    = "aws/terraform.tfstate"
    region = "eu-central-1"
  }

  # Used only while the AWS stack has not been applied yet (the PR plan before
  # the first deploy). The deploy applies AWS first, so the real values win.
  defaults = {
    upload_bucket               = ""
    presigner_access_key_id     = ""
    presigner_secret_access_key = ""
  }
}

resource "azurerm_key_vault" "kv" {
  name                       = "kv-sozluk-${random_string.suffix.result}"
  resource_group_name        = azurerm_resource_group.app.name
  location                   = azurerm_resource_group.app.location
  tenant_id                  = local.entra.azure_tenant_id
  sku_name                   = "standard"
  rbac_authorization_enabled = true # access by Azure roles, like everything else  purge_protection_enabled   = false # lets terraform destroy remove it completely
}

# Data-plane roles (Lesson 2: control plane vs data plane again):
# the pipeline may WRITE secrets, the API may only READ them.
resource "azurerm_role_assignment" "kv_pipeline" {
  scope                = azurerm_key_vault.kv.id
  role_definition_name = "Key Vault Secrets Officer"
  principal_id         = local.entra.gha_apply_principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "kv_api" {
  scope                = azurerm_key_vault.kv.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_user_assigned_identity.api.principal_id
  principal_type       = "ServicePrincipal"
}

# New role assignments take a minute or two to become active everywhere.
# Waiting here avoids a "403 Forbidden" when writing the first secret.
resource "time_sleep" "kv_roles" {
  depends_on      = [azurerm_role_assignment.kv_pipeline, azurerm_role_assignment.kv_api]
  create_duration = "90s"
}

resource "azurerm_key_vault_secret" "aws_access_key_id" {
  name         = "aws-access-key-id"
  value        = data.terraform_remote_state.aws.outputs.presigner_access_key_id
  key_vault_id = azurerm_key_vault.kv.id
  depends_on   = [time_sleep.kv_roles]
}

resource "azurerm_key_vault_secret" "aws_secret_access_key" {
  name         = "aws-secret-access-key"
  value        = data.terraform_remote_state.aws.outputs.presigner_secret_access_key
  key_vault_id = azurerm_key_vault.kv.id
  depends_on   = [time_sleep.kv_roles]
}
