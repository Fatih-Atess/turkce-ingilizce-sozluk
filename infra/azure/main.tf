resource "azurerm_resource_group" "app" {
  name     = "rg-sozluk-app"
  location = var.location
}

# Several Azure names must be globally unique; one shared random suffix
resource "random_string" "suffix" {
  length  = 6
  upper   = false
  special = false
}

# The API's identity in Entra ID. A *user-assigned* identity is created on its
# own, before the Container App exists, so the SQL server can already name it
# as its administrator (no chicken-and-egg).
resource "azurerm_user_assigned_identity" "api" {
  name                = "id-sozluk-api"
  resource_group_name = azurerm_resource_group.app.name
  location            = azurerm_resource_group.app.location
}
