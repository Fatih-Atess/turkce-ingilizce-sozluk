# Who is running Terraform? (used to grant you access below)
data "azurerm_client_config" "current" {}

# Storage account names must be globally unique, so add a random suffix
resource "random_string" "suffix" {
  length  = 6
  upper   = false
  special = false
}

resource "azurerm_resource_group" "tfstate" {
  name     = "rg-sozluk-tfstate"
  location = var.azure_location
}

resource "azurerm_storage_account" "tfstate" {
  name                            = "sozluktfstate${random_string.suffix.result}"
  resource_group_name             = azurerm_resource_group.tfstate.name
  location                        = azurerm_resource_group.tfstate.location
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  min_tls_version                 = "TLS1_2"
  allow_nested_items_to_be_public = false

  blob_properties {
    versioning_enabled = true # keeps old state versions if something goes wrong
  }

  lifecycle {
    prevent_destroy = true # protects state from an accidental destroy
  }
}

resource "azurerm_storage_container" "tfstate" {
  name                  = "tfstate"
  storage_account_id    = azurerm_storage_account.tfstate.id
  container_access_type = "private"
}

# Let you read/write state using your Entra login instead of storage keys
resource "azurerm_role_assignment" "me_state" {
  scope                = azurerm_storage_account.tfstate.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = data.azurerm_client_config.current.object_id
}