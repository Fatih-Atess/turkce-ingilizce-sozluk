# The "environment" is the shared home for container apps (network, scaling).
resource "azurerm_container_app_environment" "env" {
  name                = "cae-sozluk"
  resource_group_name = azurerm_resource_group.app.name
  location            = azurerm_resource_group.app.location
}

resource "azurerm_container_app" "api" {
  name                         = "ca-sozluk-api"
  resource_group_name          = azurerm_resource_group.app.name
  container_app_environment_id = azurerm_container_app_environment.env.id
  revision_mode                = "Single" # each deploy replaces the previous version

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.api.id]
  }

  # Public HTTPS address; Azure terminates TLS and forwards to port 8080
  ingress {
    external_enabled = true
    target_port      = 8080
    traffic_weight {
      latest_revision = true
      percentage      = 100
    }
  }

  template {
    min_replicas = 0 # scale to ZERO when nobody uses it -> no cost
    max_replicas = 1

    container {
      name   = "api"
      image  = var.api_image
      cpu    = 0.25
      memory = "0.5Gi"

      env {
        name  = "DB_SERVER"
        value = azurerm_mssql_server.sql.fully_qualified_domain_name
      }
      env {
        name  = "DB_NAME"
        value = azapi_resource.db.name
      }
      env {
        name  = "DB_AUTH"
        value = "entra"
      }
      env {
        # tells the Azure SDK which managed identity to use
        name  = "AZURE_CLIENT_ID"
        value = azurerm_user_assigned_identity.api.client_id
      }
      env {
        name  = "RUN_MIGRATIONS"
        value = "true"
      }
      env {
        # CORS: only our own front end may call the API from a browser
        name  = "ALLOWED_ORIGIN"
        value = "https://${azurerm_static_web_app.web.default_host_name}"
      }
      env {
        name  = "ENTRA_TENANT_ID"
        value = local.entra.azure_tenant_id
      }
      env {
        name  = "API_CLIENT_ID"
        value = local.entra.api_client_id
      }
    }
  }

  depends_on = [azurerm_mssql_firewall_rule.azure_services]
}
