terraform {
  required_version = ">= 1.10"
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 4.0"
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
  resource_provider_registrations = "none" # the read-only plan identity can't register providers
}