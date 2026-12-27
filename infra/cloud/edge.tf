# Managed edge protections (WEB-01): WAF with OWASP core rule set in front of
# the API load balancer, and optional Shield Advanced association. AWS Shield
# Standard provides baseline DDoS protection for the ALB automatically; Shield
# Advanced is a paid account-level subscription and is only associated when
# explicitly enabled.

resource "aws_wafv2_web_acl" "edge" {
  name  = "${local.name_prefix}-edge"
  scope = "REGIONAL"

  default_action {
    allow {}
  }

  rule {
    name     = "aws-managed-common-rules"
    priority = 1

    override_action {
      none {}
    }

    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesCommonRuleSet"
        vendor_name = "AWS"
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${local.name_prefix}-edge-common-rules"
      sampled_requests_enabled   = true
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "${local.name_prefix}-edge"
    sampled_requests_enabled   = true
  }

  tags = { Name = "${local.name_prefix}-edge-waf" }
}

resource "aws_wafv2_web_acl_association" "api" {
  resource_arn = aws_lb.api.arn
  web_acl_arn  = aws_wafv2_web_acl.edge.arn
}

# Optional: requires an active AWS Shield Advanced subscription in the account.
# Shield Standard already covers the ALB at L3/L4; do not enable this without
# security/owner approval and the subscription in place.
resource "aws_shield_protection" "api" {
  count = var.enable_shield_advanced_protection ? 1 : 0

  name         = "${local.name_prefix}-api-alb"
  resource_arn = aws_lb.api.arn
}
