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

resource "azurerm_mssql_database" "db" {
  name      = "sozluk"
  server_id = azurerm_mssql_server.sql.id

  # Serverless General Purpose: the only tier the free offer applies to
  sku_name                    = "GP_S_Gen5_2"
  max_size_gb                 = 32
  min_capacity                = 0.5
  auto_pause_delay_in_minutes = 60      # sleeps after 1 h idle -> no compute used
  storage_account_type        = "Local" # cheapest backup redundancy

  # The free offer: 100,000 vCore-seconds + 32 GB per month. If the free
  # amount runs out, PAUSE until next month instead of billing your card.
  use_free_limit                 = true
  free_limit_exhaustion_behavior = "AutoPause"
}
