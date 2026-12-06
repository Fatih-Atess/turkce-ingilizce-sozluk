output "api_url" {
  value = "https://${azurerm_container_app.api.ingress[0].fqdn}"
}

output "web_url" {
  value = "https://${azurerm_static_web_app.web.default_host_name}"
}

# Deployment token for the front end upload. "sensitive" hides it in logs;
# the pipeline reads it from state at deploy time, so it is never stored in GitHub.
output "swa_deploy_token" {
  value     = azurerm_static_web_app.web.api_key
  sensitive = true
}
