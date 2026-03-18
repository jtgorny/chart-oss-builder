# Terraform: Lightsail Container Service + ECR

This stack creates:

- ECR repository for your image
- Lightsail container service (`nano` by default)
- ECR repository policy so Lightsail can pull private images
- Lightsail deployment version with public endpoint and health check

## Prerequisites

- Terraform >= 1.6
- AWS credentials configured
- Docker

## Usage

1. Initialize:

```bash
cd tf-lightsail
terraform init
```

2. Configure variables:

```bash
cp terraform.tfvars.example terraform.tfvars
```

3. Create infrastructure:

```bash
terraform apply
```

4. Push your application image to ECR:

```bash
terraform output -raw push_image_commands
```

Run those commands from repo root (`/Users/gornyj/projects/personal/chart-oss-builder`).

5. Deploy a new image revision:

- Use a new `image_tag`, push it, then:

```bash
terraform apply -var="image_tag=<new-tag>"
```

6. Get app URL:

```bash
terraform output -raw lightsail_service_url
```

## Notes

- Health checks hit `GET /api/health`.
- `aws_lightsail_container_service_deployment_version` resources cannot be destroyed by Terraform; removing from config only removes state management (provider behavior).
- For production secrets, avoid plaintext `container_environment`; use runtime secret injection strategy.
