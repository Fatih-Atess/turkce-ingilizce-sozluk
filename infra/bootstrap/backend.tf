terraform {
  backend "s3" {
    bucket       = "sozluk-tfstate-986293906654" # <- your output
    key          = "bootstrap/terraform.tfstate"
    region       = "eu-central-1"
    encrypt      = true
    use_lockfile = true # prevents two runs from editing state at the same time
  }
}