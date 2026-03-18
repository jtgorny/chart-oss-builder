locals {
  tags = {
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

resource "aws_ecr_repository" "app" {
  name                 = var.ecr_repository_name
  image_tag_mutability = "MUTABLE"
  force_delete         = var.ecr_force_delete
  tags                 = local.tags

  image_scanning_configuration {
    scan_on_push = true
  }
}

resource "aws_lightsail_container_service" "app" {
  name        = var.service_name
  power       = var.service_power
  scale       = var.service_scale
  is_disabled = false
  tags        = local.tags

  private_registry_access {
    ecr_image_puller_role {
      is_active = true
    }
  }
}

data "aws_iam_policy_document" "ecr_pull_for_lightsail" {
  statement {
    sid    = "AllowLightsailPull"
    effect = "Allow"

    principals {
      type        = "AWS"
      identifiers = [aws_lightsail_container_service.app.private_registry_access[0].ecr_image_puller_role[0].principal_arn]
    }

    actions = [
      "ecr:BatchGetImage",
      "ecr:GetDownloadUrlForLayer"
    ]
  }
}

resource "aws_ecr_repository_policy" "lightsail_pull" {
  repository = aws_ecr_repository.app.name
  policy     = data.aws_iam_policy_document.ecr_pull_for_lightsail.json
}

resource "aws_lightsail_container_service_deployment_version" "app" {
  service_name = aws_lightsail_container_service.app.name

  container {
    container_name = var.container_name
    image          = "${aws_ecr_repository.app.repository_url}:${var.image_tag}"
    environment    = var.container_environment

    ports = {
      "${var.container_port}" = "HTTP"
    }
  }

  public_endpoint {
    container_name = var.container_name
    container_port = var.container_port

    health_check {
      path                = var.health_check_path
      success_codes       = "200-399"
      healthy_threshold   = 2
      unhealthy_threshold = 2
      interval_seconds    = 10
      timeout_seconds     = 5
    }
  }

  depends_on = [aws_ecr_repository_policy.lightsail_pull]
}
