terraform {
  required_version = ">= 1.10"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
  backend "s3" {
    bucket       = "sozluk-tfstate-986293906654"
    key          = "aws/terraform.tfstate" # its own file in the same bucket
    region       = "eu-central-1"
    encrypt      = true
    use_lockfile = true
  }
}

provider "aws" {
  region = "eu-central-1"
  default_tags {
    tags = {
      project    = "sozluk"
      managed_by = "terraform"
    }
  }
}
