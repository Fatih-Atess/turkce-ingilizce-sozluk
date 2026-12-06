# Hosts the built front end (HTML, CSS, JS) on a global CDN with HTTPS. Free.
resource "azurerm_static_web_app" "web" {
  name                = "swa-sozluk"
  resource_group_name = azurerm_resource_group.app.name
  location            = var.web_location
  sku_tier            = "Free"
  sku_size            = "Free"
}
