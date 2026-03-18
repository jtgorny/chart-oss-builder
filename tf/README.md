# Terraform: ECR + ECS Fargate

This stack creates:

- ECR repository for your container image
- VPC with 2 public subnets
- Application Load Balancer (HTTP 80)
- ECS Cluster + Fargate Service
- IAM task execution/task roles
- CloudWatch log group

## Prerequisites

- Terraform >= 1.6
- AWS credentials configured (`aws configure` or environment variables)
- Docker (for image build/push)

## Usage

1. Initialize Terraform:

```bash
cd tf
terraform init
```

2. Create a config file:

```bash
cp terraform.tfvars.example terraform.tfvars
```

3. Apply infrastructure:

```bash
terraform apply
```

4. Push image to ECR using the output command:

```bash
terraform output -raw push_image_commands
```

Run those commands from the repository root (`/Users/gornyj/projects/personal/chart-oss-builder`), then trigger a new deployment:

```bash
aws ecs update-service \
  --region "$(terraform output -raw aws_region)" \
  --cluster "$(terraform output -raw ecs_cluster_name)" \
  --service "$(terraform output -raw ecs_service_name)" \
  --force-new-deployment
```

5. Open:

```bash
terraform output -raw application_url
```

## Notes

- Health checks use `GET /api/health`.
- `wait_for_steady_state = false` is enabled so initial apply succeeds before image push.
- For production, put sensitive env vars in AWS Secrets Manager and wire them via ECS secrets.
