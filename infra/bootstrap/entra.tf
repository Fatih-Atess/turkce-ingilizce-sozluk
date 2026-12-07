# Entra ID app registrations for sign-in. They live in the BOOTSTRAP stack
# (applied from your laptop) on purpose: creating apps needs directory admin
# rights, and we do not give the pipeline that power (least privilege).

variable "web_url" {
  description = "Public address of the front end (Static Web App)"
  type        = string
  default     = "https://ambitious-forest-03d9c720f.8.azurestaticapps.net"
}

data "azuread_client_config" "current" {} # you, the person running Terraform

# Stable ids for the scope and roles we define (Entra requires GUIDs)
resource "random_uuid" "scope_access_as_user" {}
resource "random_uuid" "role_contributor" {}
resource "random_uuid" "role_importer" {}

# ---------- 1. The API: what can be asked for ----------
resource "azuread_application" "api" {
  display_name     = "sozluk-api"
  sign_in_audience = "AzureADMyOrg" # only accounts in YOUR tenant
  owners           = [data.azuread_client_config.current.object_id]

  api {
    requested_access_token_version = 2

    # Delegated permission: "the web app may call the API on behalf of the user"
    oauth2_permission_scope {
      id                         = random_uuid.scope_access_as_user.result
      value                      = "access_as_user"
      type                       = "User"
      enabled                    = true
      admin_consent_display_name = "Use the dictionary API"
      admin_consent_description  = "Lets the web app call the dictionary API as the signed-in user."
      user_consent_display_name  = "Use the dictionary API"
      user_consent_description   = "Lets the web app use the dictionary API for you."
    }
  }

  # App roles: WHAT someone may do. Assigned to users or to applications.
  app_role {
    id                   = random_uuid.role_contributor.result
    value                = "Contributor"
    display_name         = "Contributor"
    description          = "Can upload word lists (Lesson 7)"
    allowed_member_types = ["User"]
    enabled              = true
  }

  app_role {
    id                   = random_uuid.role_importer.result
    value                = "Importer.Write"
    display_name         = "Importer"
    description          = "The AWS Lambda importer may report import results (Lesson 7)"
    allowed_member_types = ["Application"]
    enabled              = true
  }

  lifecycle {
    ignore_changes = [identifier_uris] # managed by the resource below
  }
}

# The API's name in tokens' "scope": api://<client id>
resource "azuread_application_identifier_uri" "api" {
  application_id = azuread_application.api.id
  identifier_uri = "api://${azuread_application.api.client_id}"
}

resource "azuread_service_principal" "api" {
  client_id = azuread_application.api.client_id
}

# ---------- 2. The web app (SPA): who asks ----------
data "azuread_application_published_app_ids" "well_known" {}

data "azuread_service_principal" "msgraph" {
  client_id = data.azuread_application_published_app_ids.well_known.result["MicrosoftGraph"]
}

resource "azuread_application" "spa" {
  display_name     = "sozluk-web"
  sign_in_audience = "AzureADMyOrg"
  owners           = [data.azuread_client_config.current.object_id]

  # SPA = browser app: no client secret (a browser cannot keep one); it uses
  # the authorization code flow with PKCE. Entra only sends tokens back to
  # these exact addresses.
  single_page_application {
    redirect_uris = ["${var.web_url}/", "http://localhost:5173/"]
  }

  # What the web app asks for: our API scope + basic sign-in info from Graph
  required_resource_access {
    resource_app_id = azuread_application.api.client_id
    resource_access {
      id   = random_uuid.scope_access_as_user.result
      type = "Scope"
    }
  }
  required_resource_access {
    resource_app_id = data.azuread_application_published_app_ids.well_known.result["MicrosoftGraph"]
    resource_access {
      id   = data.azuread_service_principal.msgraph.oauth2_permission_scope_ids["openid"]
      type = "Scope"
    }
    resource_access {
      id   = data.azuread_service_principal.msgraph.oauth2_permission_scope_ids["profile"]
      type = "Scope"
    }
    resource_access {
      id   = data.azuread_service_principal.msgraph.oauth2_permission_scope_ids["offline_access"]
      type = "Scope"
    }
  }
}

resource "azuread_service_principal" "spa" {
  client_id = azuread_application.spa.client_id
}

# Admin consent given once, in code, so users never see a consent screen
resource "azuread_service_principal_delegated_permission_grant" "spa_api" {
  service_principal_object_id          = azuread_service_principal.spa.object_id
  resource_service_principal_object_id = azuread_service_principal.api.object_id
  claim_values                         = ["access_as_user"]
}

resource "azuread_service_principal_delegated_permission_grant" "spa_graph" {
  service_principal_object_id          = azuread_service_principal.spa.object_id
  resource_service_principal_object_id = data.azuread_service_principal.msgraph.object_id
  claim_values                         = ["openid", "profile", "offline_access"]
}

# ---------- 3. Give YOU the Contributor role (used in Lesson 7) ----------
resource "azuread_app_role_assignment" "me_contributor" {
  app_role_id         = azuread_service_principal.api.app_role_ids["Contributor"]
  principal_object_id = data.azuread_client_config.current.object_id
  resource_object_id  = azuread_service_principal.api.object_id
}

# ---------- Outputs (public identifiers, read by the azure stack) ----------
output "api_client_id" {
  value = azuread_application.api.client_id
}

output "spa_client_id" {
  value = azuread_application.spa.client_id
}

output "api_scope" {
  value = "api://${azuread_application.api.client_id}/access_as_user"
}
