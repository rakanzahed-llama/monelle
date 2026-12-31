
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "ai_usage": {
                  Row: {
                    "cache_read_tokens": number,"cache_write_tokens": number,"cost_usd": number,"created_at": string,"id": string,"input_tokens": number,"model": string | null,"output_tokens": number,"status": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cache_read_tokens"?: number,"cache_write_tokens"?: number,"cost_usd"?: number,"created_at"?: string,"id"?: string,"input_tokens"?: number,"model"?: string | null,"output_tokens"?: number,"status"?: string,"user_id": string
                  }
                  Update: {
                    "cache_read_tokens"?: number,"cache_write_tokens"?: number,"cost_usd"?: number,"created_at"?: string,"id"?: string,"input_tokens"?: number,"model"?: string | null,"output_tokens"?: number,"status"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"arrangement_payments": {
                  Row: {
                    "arrangement_id": string,"created_at": string,"id": string,"month": string,"paid_on": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "arrangement_id": string,"created_at"?: string,"id"?: string,"month": string,"paid_on"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "arrangement_id"?: string,"created_at"?: string,"id"?: string,"month"?: string,"paid_on"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "arrangement_payments_arrangement_id_user_id_fkey"
      columns: ["arrangement_id","user_id"]
isOneToOne: false
      referencedRelation: "arrangements"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"arrangements": {
                  Row: {
                    "category_id": string | null,"created_at": string,"debt_id": string | null,"her_share_pct": number,"id": string,"notes": string | null,"payer": string,"start_date": string,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category_id"?: string | null,"created_at"?: string,"debt_id"?: string | null,"her_share_pct"?: number,"id"?: string,"notes"?: string | null,"payer": string,"start_date"?: string,"title": string,"user_id"?: string
                  }
                  Update: {
                    "category_id"?: string | null,"created_at"?: string,"debt_id"?: string | null,"her_share_pct"?: number,"id"?: string,"notes"?: string | null,"payer"?: string,"start_date"?: string,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "arrangements_category_id_user_id_fkey"
      columns: ["category_id","user_id"]
isOneToOne: false
      referencedRelation: "budget_categories"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "arrangements_debt_id_user_id_fkey"
      columns: ["debt_id","user_id"]
isOneToOne: false
      referencedRelation: "debts"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"bank_connection_secrets": {
                  Row: {
                    "access_token": string,"connection_id": string,"created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "access_token": string,"connection_id": string,"created_at"?: string,"user_id": string
                  }
                  Update: {
                    "access_token"?: string,"connection_id"?: string,"created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bank_connection_secrets_connection_id_user_id_fkey"
      columns: ["connection_id","user_id"]
isOneToOne: false
      referencedRelation: "bank_connections"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"bank_connections": {
                  Row: {
                    "account_names": (string)[],"created_at": string,"id": string,"institution": string,"last_synced_at": string | null,"provider": string,"provider_ref": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_names"?: (string)[],"created_at"?: string,"id"?: string,"institution": string,"last_synced_at"?: string | null,"provider": string,"provider_ref"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "account_names"?: (string)[],"created_at"?: string,"id"?: string,"institution"?: string,"last_synced_at"?: string | null,"provider"?: string,"provider_ref"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"bank_items": {
                  Row: {
                    "account_name": string | null,"amount": number,"auto_included": boolean,"connection_id": string | null,"created_at": string,"description": string,"external_id": string | null,"id": string,"posted_on": string,"reason": string | null,"skipped_by_rule": boolean,"status": string,"suggest_skip": boolean,"suggested_category_id": string | null,"transaction_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_name"?: string | null,"amount": number,"auto_included"?: boolean,"connection_id"?: string | null,"created_at"?: string,"description": string,"external_id"?: string | null,"id"?: string,"posted_on": string,"reason"?: string | null,"skipped_by_rule"?: boolean,"status"?: string,"suggest_skip"?: boolean,"suggested_category_id"?: string | null,"transaction_id"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "account_name"?: string | null,"amount"?: number,"auto_included"?: boolean,"connection_id"?: string | null,"created_at"?: string,"description"?: string,"external_id"?: string | null,"id"?: string,"posted_on"?: string,"reason"?: string | null,"skipped_by_rule"?: boolean,"status"?: string,"suggest_skip"?: boolean,"suggested_category_id"?: string | null,"transaction_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bank_items_connection_fkey"
      columns: ["connection_id","user_id"]
isOneToOne: false
      referencedRelation: "bank_connections"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "bank_items_suggested_category_fkey"
      columns: ["suggested_category_id","user_id"]
isOneToOne: false
      referencedRelation: "budget_categories"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "bank_items_transaction_fkey"
      columns: ["transaction_id","user_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"bank_rules": {
                  Row: {
                    "action": string,"category_id": string | null,"created_at": string,"display_name": string,"id": string,"learned": boolean,"match_text": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"category_id"?: string | null,"created_at"?: string,"display_name": string,"id"?: string,"learned"?: boolean,"match_text": string,"user_id"?: string
                  }
                  Update: {
                    "action"?: string,"category_id"?: string | null,"created_at"?: string,"display_name"?: string,"id"?: string,"learned"?: boolean,"match_text"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bank_rules_category_fkey"
      columns: ["category_id","user_id"]
isOneToOne: false
      referencedRelation: "budget_categories"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"big_sums": {
                  Row: {
                    "account_id": string | null,"amount": number,"created_at": string,"done": NonNullable<Json>,"extra_months": number,"id": string,"kind": string,"received_on": string,"tax_set_aside": number | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id"?: string | null,"amount": number,"created_at"?: string,"done"?: NonNullable<Json>,"extra_months"?: number,"id"?: string,"kind"?: string,"received_on"?: string,"tax_set_aside"?: number | null,"user_id"?: string
                  }
                  Update: {
                    "account_id"?: string | null,"amount"?: number,"created_at"?: string,"done"?: NonNullable<Json>,"extra_months"?: number,"id"?: string,"kind"?: string,"received_on"?: string,"tax_set_aside"?: number | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "big_sums_account_id_user_id_fkey"
      columns: ["account_id","user_id"]
isOneToOne: false
      referencedRelation: "financial_accounts"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"budget_categories": {
                  Row: {
                    "archived": boolean,"bill_amount": number | null,"bucket": Database["public"]['Enums']["bucket"],"created_at": string,"day_checked": boolean,"due_day": number | null,"every_months": number,"id": string,"monthly_limit": number,"name": string,"next_due_on": string | null,"owner": Database["public"]['Enums']["owner_tag"],"sort_order": number,"split_pct": number | null,"system_key": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived"?: boolean,"bill_amount"?: number | null,"bucket": Database["public"]['Enums']["bucket"],"created_at"?: string,"day_checked"?: boolean,"due_day"?: number | null,"every_months"?: number,"id"?: string,"monthly_limit"?: number,"name": string,"next_due_on"?: string | null,"owner"?: Database["public"]['Enums']["owner_tag"],"sort_order"?: number,"split_pct"?: number | null,"system_key"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "archived"?: boolean,"bill_amount"?: number | null,"bucket"?: Database["public"]['Enums']["bucket"],"created_at"?: string,"day_checked"?: boolean,"due_day"?: number | null,"every_months"?: number,"id"?: string,"monthly_limit"?: number,"name"?: string,"next_due_on"?: string | null,"owner"?: Database["public"]['Enums']["owner_tag"],"sort_order"?: number,"split_pct"?: number | null,"system_key"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"chat_threads": {
                  Row: {
                    "display": NonNullable<Json>,"id": string,"messages": NonNullable<Json>,"proposals": NonNullable<Json>,"title": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "display"?: NonNullable<Json>,"id"?: string,"messages"?: NonNullable<Json>,"proposals"?: NonNullable<Json>,"title"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "display"?: NonNullable<Json>,"id"?: string,"messages"?: NonNullable<Json>,"proposals"?: NonNullable<Json>,"title"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"checklist_progress": {
                  Row: {
                    "completed_at": string,"task_key": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string,"task_key": string,"user_id"?: string
                  }
                  Update: {
                    "completed_at"?: string,"task_key"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"debts": {
                  Row: {
                    "balance": number,"id": string,"interest_rate": number | null,"lender": string | null,"minimum_payment": number,"name": string,"note": string | null,"owner": Database["public"]['Enums']["owner_tag"],"payment_checked": boolean,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "balance"?: number,"id"?: string,"interest_rate"?: number | null,"lender"?: string | null,"minimum_payment"?: number,"name": string,"note"?: string | null,"owner"?: Database["public"]['Enums']["owner_tag"],"payment_checked"?: boolean,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "balance"?: number,"id"?: string,"interest_rate"?: number | null,"lender"?: string | null,"minimum_payment"?: number,"name"?: string,"note"?: string | null,"owner"?: Database["public"]['Enums']["owner_tag"],"payment_checked"?: boolean,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"documents": {
                  Row: {
                    "arrangement_id": string | null,"child_cost_id": string | null,"created_at": string,"document_date": string | null,"id": string,"kind": string,"mime_type": string,"note": string | null,"size_bytes": number,"storage_path": string,"support_receipt_id": string | null,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "arrangement_id"?: string | null,"child_cost_id"?: string | null,"created_at"?: string,"document_date"?: string | null,"id"?: string,"kind"?: string,"mime_type": string,"note"?: string | null,"size_bytes": number,"storage_path": string,"support_receipt_id"?: string | null,"title": string,"user_id"?: string
                  }
                  Update: {
                    "arrangement_id"?: string | null,"child_cost_id"?: string | null,"created_at"?: string,"document_date"?: string | null,"id"?: string,"kind"?: string,"mime_type"?: string,"note"?: string | null,"size_bytes"?: number,"storage_path"?: string,"support_receipt_id"?: string | null,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_arrangement_id_user_id_fkey"
      columns: ["arrangement_id","user_id"]
isOneToOne: false
      referencedRelation: "arrangements"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "documents_child_cost_id_user_id_fkey"
      columns: ["child_cost_id","user_id"]
isOneToOne: false
      referencedRelation: "shared_child_costs"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "documents_support_receipt_id_user_id_fkey"
      columns: ["support_receipt_id","user_id"]
isOneToOne: false
      referencedRelation: "support_receipts"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"early_access": {
                  Row: {
                    "email": string,"id": string,"invite_expires_at": string | null,"invite_hash": string | null,"invited_at": string | null,"joined_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "email": string,"id"?: string,"invite_expires_at"?: string | null,"invite_hash"?: string | null,"invited_at"?: string | null,"joined_at"?: string
                  }
                  Update: {
                    "email"?: string,"id"?: string,"invite_expires_at"?: string | null,"invite_hash"?: string | null,"invited_at"?: string | null,"joined_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"error_reports": {
                  Row: {
                    "created_at": string,"id": number,"message": string,"release": string | null,"route": string | null,"source": string,"stack": string | null,"user_agent": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"message": string,"release"?: string | null,"route"?: string | null,"source": string,"stack"?: string | null,"user_agent"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"message"?: string,"release"?: string | null,"route"?: string | null,"source"?: string,"stack"?: string | null,"user_agent"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"financial_accounts": {
                  Row: {
                    "account_type": string,"balance": number,"id": string,"institution": string | null,"name": string,"owner": Database["public"]['Enums']["owner_tag"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_type": string,"balance"?: number,"id"?: string,"institution"?: string | null,"name": string,"owner"?: Database["public"]['Enums']["owner_tag"],"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "account_type"?: string,"balance"?: number,"id"?: string,"institution"?: string | null,"name"?: string,"owner"?: Database["public"]['Enums']["owner_tag"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"goal_contributions": {
                  Row: {
                    "amount": number,"contributed_on": string,"created_at": string,"goal_id": string,"id": string,"source": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"contributed_on"?: string,"created_at"?: string,"goal_id": string,"id"?: string,"source"?: string,"user_id"?: string
                  }
                  Update: {
                    "amount"?: number,"contributed_on"?: string,"created_at"?: string,"goal_id"?: string,"id"?: string,"source"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "goal_contributions_goal_id_user_id_fkey"
      columns: ["goal_id","user_id"]
isOneToOne: false
      referencedRelation: "savings_goals"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"helpers": {
                  Row: {
                    "accepted_at": string | null,"created_at": string,"helper_user_id": string | null,"id": string,"invite_expires_at": string | null,"invite_hash": string | null,"label": string,"last_viewed_at": string | null,"owner_name": string,"sections": (string)[],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"created_at"?: string,"helper_user_id"?: string | null,"id"?: string,"invite_expires_at"?: string | null,"invite_hash"?: string | null,"label": string,"last_viewed_at"?: string | null,"owner_name"?: string,"sections": (string)[],"user_id": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"created_at"?: string,"helper_user_id"?: string | null,"id"?: string,"invite_expires_at"?: string | null,"invite_hash"?: string | null,"label"?: string,"last_viewed_at"?: string | null,"owner_name"?: string,"sections"?: (string)[],"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"income_sources": {
                  Row: {
                    "amount": number,"created_at": string,"day_checked": boolean,"frequency": string,"id": string,"is_support": boolean,"name": string,"next_pay_on": string | null,"owner": Database["public"]['Enums']["owner_tag"],"pay_amount": number | null,"pay_day": number,"support_since": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"day_checked"?: boolean,"frequency"?: string,"id"?: string,"is_support"?: boolean,"name": string,"next_pay_on"?: string | null,"owner"?: Database["public"]['Enums']["owner_tag"],"pay_amount"?: number | null,"pay_day"?: number,"support_since"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"day_checked"?: boolean,"frequency"?: string,"id"?: string,"is_support"?: boolean,"name"?: string,"next_pay_on"?: string | null,"owner"?: Database["public"]['Enums']["owner_tag"],"pay_amount"?: number | null,"pay_day"?: number,"support_since"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"plus_code_attempts": {
                  Row: {
                    "at": string,"id": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"id"?: never,"user_id": string
                  }
                  Update: {
                    "at"?: string,"id"?: never,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"plus_codes": {
                  Row: {
                    "code": string,"created_at": string,"expires_at": string | null,"note": string | null,"plus_days": number,"uses_remaining": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"expires_at"?: string | null,"note"?: string | null,"plus_days": number,"uses_remaining": number
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"expires_at"?: string | null,"note"?: string | null,"plus_days"?: number,"uses_remaining"?: number
                  }
                  Relationships: [
                    
                  ]
                },"plus_redemptions": {
                  Row: {
                    "code": string,"id": string,"plus_until": string,"redeemed_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"id"?: string,"plus_until": string,"redeemed_at"?: string,"user_id": string
                  }
                  Update: {
                    "code"?: string,"id"?: string,"plus_until"?: string,"redeemed_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "auto_include_known_vendors": boolean,"checkin_week": string | null,"child_cost_share_pct": number,"created_at": string,"discreet_mode": boolean,"first_name": string,"has_children": boolean | null,"has_former_partner": boolean | null,"involvement": string | null,"no_debts": boolean,"notify_arrangements": boolean,"notify_bills": boolean,"notify_checkin": boolean,"notify_review": boolean,"notify_support": boolean,"onboarded_at": string | null,"shares_child_costs": boolean,"situation": string | null,"steady_seen_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auto_include_known_vendors"?: boolean,"checkin_week"?: string | null,"child_cost_share_pct"?: number,"created_at"?: string,"discreet_mode"?: boolean,"first_name"?: string,"has_children"?: boolean | null,"has_former_partner"?: boolean | null,"involvement"?: string | null,"no_debts"?: boolean,"notify_arrangements"?: boolean,"notify_bills"?: boolean,"notify_checkin"?: boolean,"notify_review"?: boolean,"notify_support"?: boolean,"onboarded_at"?: string | null,"shares_child_costs"?: boolean,"situation"?: string | null,"steady_seen_at"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "auto_include_known_vendors"?: boolean,"checkin_week"?: string | null,"child_cost_share_pct"?: number,"created_at"?: string,"discreet_mode"?: boolean,"first_name"?: string,"has_children"?: boolean | null,"has_former_partner"?: boolean | null,"involvement"?: string | null,"no_debts"?: boolean,"notify_arrangements"?: boolean,"notify_bills"?: boolean,"notify_checkin"?: boolean,"notify_review"?: boolean,"notify_support"?: boolean,"onboarded_at"?: string | null,"shares_child_costs"?: boolean,"situation"?: string | null,"steady_seen_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"endpoint": string,"id": string,"last_sent_on": string | null,"p256dh": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"endpoint": string,"id"?: string,"last_sent_on"?: string | null,"p256dh": string,"user_id"?: string
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"endpoint"?: string,"id"?: string,"last_sent_on"?: string | null,"p256dh"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"savings_goals": {
                  Row: {
                    "cadence": string,"created_at": string,"current_amount": number,"id": string,"is_emergency_fund": boolean,"kind": string,"monthly_contribution": number,"sunday_leftovers": boolean,"target_amount": number | null,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cadence"?: string,"created_at"?: string,"current_amount"?: number,"id"?: string,"is_emergency_fund"?: boolean,"kind"?: string,"monthly_contribution"?: number,"sunday_leftovers"?: boolean,"target_amount"?: number | null,"title": string,"user_id"?: string
                  }
                  Update: {
                    "cadence"?: string,"created_at"?: string,"current_amount"?: number,"id"?: string,"is_emergency_fund"?: boolean,"kind"?: string,"monthly_contribution"?: number,"sunday_leftovers"?: boolean,"target_amount"?: number | null,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"shared_child_costs": {
                  Row: {
                    "amount": number,"her_share_pct": number,"id": string,"incurred_on": string,"kind": string,"name": string,"note": string | null,"paid_by": string,"settled": boolean,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"her_share_pct"?: number,"id"?: string,"incurred_on"?: string,"kind"?: string,"name": string,"note"?: string | null,"paid_by": string,"settled"?: boolean,"user_id"?: string
                  }
                  Update: {
                    "amount"?: number,"her_share_pct"?: number,"id"?: string,"incurred_on"?: string,"kind"?: string,"name"?: string,"note"?: string | null,"paid_by"?: string,"settled"?: boolean,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"signup_settings": {
                  Row: {
                    "id": boolean,"open": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: boolean,"open"?: boolean
                  }
                  Update: {
                    "id"?: boolean,"open"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"support_receipts": {
                  Row: {
                    "amount": number | null,"bank_item_id": string | null,"created_at": string,"expected_amount": number | null,"id": string,"income_source_id": string,"month": string,"note": string | null,"received_on": string | null,"status": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: number | null,"bank_item_id"?: string | null,"created_at"?: string,"expected_amount"?: number | null,"id"?: string,"income_source_id": string,"month": string,"note"?: string | null,"received_on"?: string | null,"status"?: string,"user_id"?: string
                  }
                  Update: {
                    "amount"?: number | null,"bank_item_id"?: string | null,"created_at"?: string,"expected_amount"?: number | null,"id"?: string,"income_source_id"?: string,"month"?: string,"note"?: string | null,"received_on"?: string | null,"status"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "support_receipts_bank_item_fkey"
      columns: ["bank_item_id","user_id"]
isOneToOne: false
      referencedRelation: "bank_items"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "support_receipts_income_source_fkey"
      columns: ["income_source_id","user_id"]
isOneToOne: false
      referencedRelation: "income_sources"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"transactions": {
                  Row: {
                    "amount": number,"category_id": string,"created_at": string,"id": string,"note": string | null,"payment_method": string | null,"source": string,"spent_on": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"category_id": string,"created_at"?: string,"id"?: string,"note"?: string | null,"payment_method"?: string | null,"source"?: string,"spent_on": string,"user_id"?: string
                  }
                  Update: {
                    "amount"?: number,"category_id"?: string,"created_at"?: string,"id"?: string,"note"?: string | null,"payment_method"?: string | null,"source"?: string,"spent_on"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "transactions_category_fkey"
      columns: ["category_id","user_id"]
isOneToOne: false
      referencedRelation: "budget_categories"
      referencedColumns: ["id","user_id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_helper_invite":
{ Args: { "p_token": string }; Returns: Json
                           },
"ai_cost_since":
{ Args: { "p_since": string }; Returns: number
                           },
"complete_onboarding":
{ Args: { "p_accounts": Json,"p_categories": Json,"p_debts": Json,"p_goals": Json,"p_income": Json,"p_profile": Json }; Returns: undefined
                           },
"create_helper_invite":
{ Args: { "p_label": string,"p_sections": (string)[] }; Returns: Json
                           },
"helper_can_read":
{ Args: { "p_owner": string,"p_section": string }; Returns: boolean
                           },
"helper_can_read_folder":
{ Args: { "p_folder": string,"p_section": string }; Returns: boolean
                           },
"helper_seen":
{ Args: { "p_owner": string }; Returns: undefined
                           },
"is_plus":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"join_early_access":
{ Args: { "p_email": string }; Returns: string
                           },
"mfa_ok":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"redeem_plus_code":
{ Args: { "p_code": string }; Returns: Json
                           },
"save_changes":
{ Args: { "p_ops": Json,"p_proposal"?: string,"p_status"?: string,"p_thread"?: string }; Returns: boolean
                           },
"save_chat_turn":
{ Args: { "p_display": Json,"p_messages": Json,"p_proposals": Json,"p_thread": string,"p_title": string }; Returns: undefined
                           },
"set_proposal_status":
{ Args: { "p_proposal": string,"p_status": string,"p_thread": string }; Returns: boolean
                           }
          }
          Enums: {
            "bucket": "fixed"|"variable"|"flexible","owner_tag": "mine"|"joint"|"former_partner"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "bucket": ["fixed", "variable", "flexible"],"owner_tag": ["mine", "joint", "former_partner"]
          }
        }
} as const
