resource "azurerm_mssql_server" "sql" {
  name                = "sql-sozluk-${random_string.suffix.result}"
  resource_group_name = azurerm_resource_group.app.name
  location            = azurerm_resource_group.app.location
  version             = "12.0"
  minimum_tls_version = "1.2"

  # Entra-only login: there is NO SQL username/password anywhere. The API's
  # managed identity is the administrator and logs in with an Entra token.
  azuread_administrator {
    login_username              = azurerm_user_assigned_identity.api.name
    object_id                   = azurerm_user_assigned_identity.api.principal_id
    azuread_authentication_only = true
  }
}

# Network: 0.0.0.0 - 0.0.0.0 is Azure's special rule for "allow traffic from
# Azure services". The Container App's outgoing IPs are not fixed, so this is
# the simple option. A private network would be stricter but costs money.
resource "azurerm_mssql_firewall_rule" "azure_services" {
  name             = "AllowAzureServices"
  server_id        = azurerm_mssql_server.sql.id
  start_ip_address = "0.0.0.0"
  end_ip_address   = "0.0.0.0"
}

# Created with azapi: the azurerm provider version we use does not support the
# free-offer settings yet, so we send them straight to Azure's API (ARM).
resource "azapi_resource" "db" {
  type      = "Microsoft.Sql/servers/databases@2023-08-01"
  name      = "sozluk"
  parent_id = azurerm_mssql_server.sql.id
  location  = azurerm_mssql_server.sql.location

  body = {
    sku = {
      name     = "GP_S_Gen5" # serverless General Purpose: the free offer's tier
      tier     = "GeneralPurpose"
      family   = "Gen5"
      capacity = 2
    }
    properties = {
      createMode                       = "Default"
      maxSizeBytes                     = 34359738368 # 32 GB, the free limit
      requestedBackupStorageRedundancy = "Local"
      useFreeLimit                     = true        # apply the free offer
      freeLimitExhaustionBehavior      = "AutoPause" # never bill: pause until next month
    }
  }
}