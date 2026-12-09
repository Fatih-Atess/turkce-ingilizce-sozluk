terraform {
  required_version = ">= 1.10"
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 4.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }

    azapi = {
      source  = "Azure/azapi"
      version = "~> 2.0"
    }
    time = {
      source  = "hashicorp/time"
      version = "~> 0.12"
    }
  }
  backend "azurerm" {
    resource_group_name  = "rg-sozluk-tfstate"
    storage_account_name = "sozluktfstateesu3nr"
    container_name       = "tfstate"
    key                  = "azure/terraform.tfstate"
    use_azuread_auth     = true # Entra identity, not storage keys
  }
}

provider "azurerm" {
  features {}
  resource_provider_registrations = "none" # registered once by hand (see README)
}
provider "azapi" {}
