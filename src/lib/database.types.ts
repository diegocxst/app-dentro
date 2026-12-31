// Generado con: npx supabase gen types typescript --remote --schema public
// Proyecto dev dentro-dentistas-app · migraciones 0001–0064 · 2026-12-29. NO editar a mano: regenerar tras cada migración.
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      account_consents: {
        Row: {
          accepted_at: string
          id: number
          notice_id: string
          source: Database["public"]["Enums"]["consent_source"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string
          id?: never
          notice_id: string
          source: Database["public"]["Enums"]["consent_source"]
          user_id: string
        }
        Update: {
          accepted_at?: string
          id?: never
          notice_id?: string
          source?: Database["public"]["Enums"]["consent_source"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_consents_notice_id_fkey"
            columns: ["notice_id"]
            isOneToOne: false
            referencedRelation: "privacy_notices"
            referencedColumns: ["id"]
          },
        ]
      }
      announcement_reads: {
        Row: {
          announcement_id: string
          member_id: string
          read_at: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          announcement_id: string
          member_id: string
          read_at?: string
          tenant_id: string
        }
        Update: {
          announcement_id?: string
          member_id?: string
          read_at?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcement_reads_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcement_reads_tenant_id_member_id_fkey"
            columns: ["tenant_id", "member_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      announcements: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          audience: string
          body: string
          created_at: string
          created_by: string | null
          ends_on: string | null
          from_platform: boolean
          id: string
          image_alt: string | null
          image_path: string | null
          link_url: string | null
          tenant_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          audience?: string
          body: string
          created_at?: string
          created_by?: string | null
          ends_on?: string | null
          from_platform?: boolean
          id?: string
          image_alt?: string | null
          image_path?: string | null
          link_url?: string | null
          tenant_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          audience?: string
          body?: string
          created_at?: string
          created_by?: string | null
          ends_on?: string | null
          from_platform?: boolean
          id?: string
          image_alt?: string | null
          image_path?: string | null
          link_url?: string | null
          tenant_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcements_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      appointments: {
        Row: {
          branch_id: string
          cancel_reason: string | null
          chair_id: string
          created_at: string
          created_by: string | null
          doctor_id: string
          ends_at: string
          id: string
          kind: Database["public"]["Enums"]["appointment_kind"]
          lead_id: string | null
          notes: string | null
          patient_id: string | null
          remind_minutes: number | null
          remind_set_at: string
          starts_at: string
          status: Database["public"]["Enums"]["appointment_status"]
          tenant_id: string
          treatment_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          cancel_reason?: string | null
          chair_id: string
          created_at?: string
          created_by?: string | null
          doctor_id: string
          ends_at: string
          id?: string
          kind?: Database["public"]["Enums"]["appointment_kind"]
          lead_id?: string | null
          notes?: string | null
          patient_id?: string | null
          remind_minutes?: number | null
          remind_set_at?: string
          starts_at: string
          status?: Database["public"]["Enums"]["appointment_status"]
          tenant_id: string
          treatment_id?: string | null
          updated_at?: string
        }
        Update: {
          branch_id?: string
          cancel_reason?: string | null
          chair_id?: string
          created_at?: string
          created_by?: string | null
          doctor_id?: string
          ends_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["appointment_kind"]
          lead_id?: string | null
          notes?: string | null
          patient_id?: string | null
          remind_minutes?: number | null
          remind_set_at?: string
          starts_at?: string
          status?: Database["public"]["Enums"]["appointment_status"]
          tenant_id?: string
          treatment_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_lead_fk"
            columns: ["tenant_id", "lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "appointments_tenant_id_branch_id_chair_id_fkey"
            columns: ["tenant_id", "branch_id", "chair_id"]
            isOneToOne: false
            referencedRelation: "chairs"
            referencedColumns: ["tenant_id", "branch_id", "id"]
          },
          {
            foreignKeyName: "appointments_tenant_id_branch_id_fkey"
            columns: ["tenant_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "appointments_tenant_id_doctor_id_fkey"
            columns: ["tenant_id", "doctor_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "appointments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_tenant_id_patient_id_fkey"
            columns: ["tenant_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "appointments_tenant_id_treatment_id_fkey"
            columns: ["tenant_id", "treatment_id"]
            isOneToOne: false
            referencedRelation: "treatments"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      arco_requests: {
        Row: {
          channel: string
          created_at: string
          created_by: string | null
          details: string | null
          due_on: string
          id: string
          patient_id: string
          received_on: string
          resolved_at: string | null
          resolved_by: string | null
          response: string | null
          right: Database["public"]["Enums"]["arco_right"]
          status: Database["public"]["Enums"]["arco_status"]
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          created_at?: string
          created_by?: string | null
          details?: string | null
          due_on: string
          id?: string
          patient_id: string
          received_on: string
          resolved_at?: string | null
          resolved_by?: string | null
          response?: string | null
          right: Database["public"]["Enums"]["arco_right"]
          status?: Database["public"]["Enums"]["arco_status"]
          tenant_id: string
        }
        Update: {
          channel?: string
          created_at?: string
          created_by?: string | null
          details?: string | null
          due_on?: string
          id?: string
          patient_id?: string
          received_on?: string
          resolved_at?: string | null
          resolved_by?: string | null
          response?: string | null
          right?: Database["public"]["Enums"]["arco_right"]
          status?: Database["public"]["Enums"]["arco_status"]
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "arco_requests_tenant_id_patient_id_fkey"
            columns: ["tenant_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          entity: string
          entity_id: string | null
          id: number
          tenant_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity: string
          entity_id?: string | null
          id?: never
          tenant_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity?: string
          entity_id?: string | null
          id?: never
          tenant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          address: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          opening_hours: NonNullable<Json>
          tenant_id: string
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          opening_hours?: NonNullable<Json>
          tenant_id: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          address?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          opening_hours?: NonNullable<Json>
          tenant_id?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "branches_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_events: {
        Row: {
          all_day: boolean
          branch_id: string
          created_at: string
          created_by: string | null
          ends_at: string
          for_team: boolean
          id: string
          kind: Database["public"]["Enums"]["event_kind"]
          member_id: string | null
          notes: string | null
          remind_minutes: number | null
          remind_set_at: string
          repeat: string
          repeat_until: string | null
          series_id: string | null
          starts_at: string
          tenant_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          all_day?: boolean
          branch_id: string
          created_at?: string
          created_by?: string | null
          ends_at: string
          for_team?: boolean
          id?: string
          kind?: Database["public"]["Enums"]["event_kind"]
          member_id?: string | null
          notes?: string | null
          remind_minutes?: number | null
          remind_set_at?: string
          repeat?: string
          repeat_until?: string | null
          series_id?: string | null
          starts_at: string
          tenant_id: string
          title: string
          updated_at?: string
        }
        Update: {
          all_day?: boolean
          branch_id?: string
          created_at?: string
          created_by?: string | null
          ends_at?: string
          for_team?: boolean
          id?: string
          kind?: Database["public"]["Enums"]["event_kind"]
          member_id?: string | null
          notes?: string | null
          remind_minutes?: number | null
          remind_set_at?: string
          repeat?: string
          repeat_until?: string | null
          series_id?: string | null
          starts_at?: string
          tenant_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_events_tenant_id_branch_id_fkey"
            columns: ["tenant_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "calendar_events_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_events_tenant_id_member_id_fkey"
            columns: ["tenant_id", "member_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      chairs: {
        Row: {
          branch_id: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "chairs_tenant_id_branch_id_fkey"
            columns: ["tenant_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "chairs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      clinical_exam_versions: {
        Row: {
          captured_by: string | null
          captured_member: string | null
          content: NonNullable<Json>
          created_at: string
          id: string
          patient_id: string
          schema_version: number
          tenant_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          captured_by?: string | null
          captured_member?: string | null
          content: NonNullable<Json>
          created_at?: string
          id?: string
          patient_id: string
          schema_version?: number
          tenant_id: string
          version: number
        }
        Update: {
          captured_by?: string | null
          captured_member?: string | null
          content?: NonNullable<Json>
          created_at?: string
          id?: string
          patient_id?: string
          schema_version?: number
          tenant_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "clinical_exam_versions_tenant_id_captured_member_fkey"
            columns: ["tenant_id", "captured_member"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "clinical_exam_versions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinical_exam_versions_tenant_id_patient_id_fkey"
            columns: ["tenant_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      clinical_history_signatures: {
        Row: {
          chart_mark: string
          doctor_signature_id: string
          exam_version: number | null
          history_version: number
          id: string
          patient_id: string
          patient_signature_id: string
          signed_at: string
          signed_member: string
          statement: string
          statement_version: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          chart_mark: string
          doctor_signature_id: string
          exam_version?: number | null
          history_version: number
          id?: string
          patient_id: string
          patient_signature_id: string
          signed_at?: string
          signed_member: string
          statement: string
          statement_version: string
          tenant_id: string
        }
        Update: {
          chart_mark?: string
          doctor_signature_id?: string
          exam_version?: number | null
          history_version?: number
          id?: string
          patient_id?: string
          patient_signature_id?: string
          signed_at?: string
          signed_member?: string
          statement?: string
          statement_version?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "clinical_history_signatures_patient_id_exam_version_fkey"
            columns: ["patient_id", "exam_version"]
            isOneToOne: false
            referencedRelation: "clinical_exam_versions"
            referencedColumns: ["patient_id", "version"]
          },
          {
            foreignKeyName: "clinical_history_signatures_patient_id_history_version_fkey"
            columns: ["patient_id", "history_version"]
            isOneToOne: false
            referencedRelation: "clinical_history_versions"
            referencedColumns: ["patient_id", "version"]
          },
          {
            foreignKeyName: "clinical_history_signatures_tenant_id_doctor_signature_id_fkey"
            columns: ["tenant_id", "doctor_signature_id"]
            isOneToOne: false
            referencedRelation: "signatures"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "clinical_history_signatures_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinical_history_signatures_tenant_id_patient_id_fkey"
            columns: ["tenant_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "clinical_history_signatures_tenant_id_patient_signature_id_fkey"
            columns: ["tenant_id", "patient_signature_id"]
            isOneToOne: false
            referencedRelation: "signatures"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "clinical_history_signatures_tenant_id_signed_member_fkey"
            columns: ["tenant_id", "signed_member"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      clinical_history_versions: {
        Row: {
          captured_by: string | null
          captured_member: string | null
          content: NonNullable<Json>
          created_at: string
          id: string
          patient_id: string
          schema_version: number
          tenant_id: string
          validated_at: string | null
          validated_member: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          captured_by?: string | null
          captured_member?: string | null
          content: NonNullable<Json>
          created_at?: string
          id?: string
          patient_id: string
          schema_version?: number
          tenant_id: string
          validated_at?: string | null
          validated_member?: string | null
          version: number
        }
        Update: {
          captured_by?: string | null
          captured_member?: string | null
          content?: NonNullable<Json>
          created_at?: string
          id?: string
          patient_id?: string
          schema_version?: number
          tenant_id?: string
          validated_at?: string | null
          validated_member?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "clinical_history_versions_tenant_id_captured_member_fkey"
            columns: ["tenant_id", "captured_member"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "clinical_history_versions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinical_history_versions_tenant_id_patient_id_fkey"
            columns: ["tenant_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "clinical_history_versions_tenant_id_validated_member_fkey"
            columns: ["tenant_id", "validated_member"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      commission_entries: {
        Row: {
          allocation_id: string
          amount: number
          base: number
          created_at: string
          doctor_id: string
          fixed_amount: number | null
          id: string
          kind: Database["public"]["Enums"]["commission_entry_kind"]
          payment_id: string
          payout_id: string | null
          period_date: string
          rate: number
          scheme_id: string | null
          tenant_id: string
          treatment_id: string | null
          voided_at: string | null
        }
        ComputedFields: never
        Insert: {
          allocation_id: string
          amount: number
          base: number
          created_at?: string
          doctor_id: string
          fixed_amount?: number | null
          id?: string
          kind?: Database["public"]["Enums"]["commission_entry_kind"]
          payment_id: string
          payout_id?: string | null
          period_date: string
          rate: number
          scheme_id?: string | null
          tenant_id: string
          treatment_id?: string | null
          voided_at?: string | null
        }
        Update: {
          allocation_id?: string
          amount?: number
          base?: number
          created_at?: string
          doctor_id?: string
          fixed_amount?: number | null
          id?: string
          kind?: Database["public"]["Enums"]["commission_entry_kind"]
          payment_id?: string
          payout_id?: string | null
          period_date?: string
          rate?: number
          scheme_id?: string | null
          tenant_id?: string
          treatment_id?: string | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "commission_entries_allocation_fk"
            columns: ["tenant_id", "allocation_id"]
            isOneToOne: false
            referencedRelation: "payment_allocations"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "commission_entries_tenant_id_doctor_id_fkey"
            columns: ["tenant_id", "doctor_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "commission_entries_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_entries_tenant_id_payment_id_fkey"
            columns: ["tenant_id", "payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "commission_entries_tenant_id_payout_id_fkey"
            columns: ["tenant_id", "payout_id"]
            isOneToOne: false
            referencedRelation: "commission_payouts"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "commission_entries_tenant_id_scheme_id_fkey"
            columns: ["tenant_id", "scheme_id"]
            isOneToOne: false
            referencedRelation: "commission_schemes"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "commission_entries_treatment_fk"
            columns: ["tenant_id", "treatment_id"]
            isOneToOne: false
            referencedRelation: "treatments"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      commission_payouts: {
        Row: {
          commissions: number
          doctor_id: string
          id: string
          notes: string | null
          paid_at: string
          paid_by: string | null
          period_from: string
          period_to: string
          rent: number
          tenant_id: string
          total: number
        }
        ComputedFields: never
        Insert: {
          commissions: number
          doctor_id: string
          id?: string
          notes?: string | null
          paid_at?: string
          paid_by?: string | null
          period_from: string
          period_to: string
          rent?: number
          tenant_id: string
          total: number
        }
        Update: {
          commissions?: number
          doctor_id?: string
          id?: string
          notes?: string | null
          paid_at?: string
          paid_by?: string | null
          period_from?: string
          period_to?: string
          rent?: number
          tenant_id?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "commission_payouts_tenant_id_doctor_id_fkey"
            columns: ["tenant_id", "doctor_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "commission_payouts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_schemes: {
        Row: {
          created_by: string | null
          ended_at: string | null
          id: string
          kind: Database["public"]["Enums"]["commission_kind"]
          membership_id: string
          percent: number | null
          rent_amount: number | null
          started_at: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          created_by?: string | null
          ended_at?: string | null
          id?: string
          kind: Database["public"]["Enums"]["commission_kind"]
          membership_id: string
          percent?: number | null
          rent_amount?: number | null
          started_at?: string
          tenant_id: string
        }
        Update: {
          created_by?: string | null
          ended_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["commission_kind"]
          membership_id?: string
          percent?: number | null
          rent_amount?: number | null
          started_at?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commission_schemes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_schemes_tenant_id_membership_id_fkey"
            columns: ["tenant_id", "membership_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      commission_treatment_rules: {
        Row: {
          amount: number | null
          created_at: string
          created_by: string | null
          id: string
          membership_id: string
          percent: number | null
          tenant_id: string
          treatment_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          membership_id: string
          percent?: number | null
          tenant_id: string
          treatment_id: string
          updated_at?: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          membership_id?: string
          percent?: number | null
          tenant_id?: string
          treatment_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "commission_treatment_rules_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_treatment_rules_tenant_id_membership_id_fkey"
            columns: ["tenant_id", "membership_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "commission_treatment_rules_tenant_id_treatment_id_fkey"
            columns: ["tenant_id", "treatment_id"]
            isOneToOne: false
            referencedRelation: "treatments"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      doctor_settings: {
        Row: {
          calendar_color: string | null
          created_at: string
          membership_id: string
          phone_e164: string | null
          schedule: Json | null
          specialty: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          calendar_color?: string | null
          created_at?: string
          membership_id: string
          phone_e164?: string | null
          schedule?: Json | null
          specialty?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          calendar_color?: string | null
          created_at?: string
          membership_id?: string
          phone_e164?: string | null
          schedule?: Json | null
          specialty?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "doctor_settings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "doctor_settings_tenant_id_membership_id_fkey"
            columns: ["tenant_id", "membership_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      document_access_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          document_id: string
          id: number
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          document_id: string
          id?: never
          tenant_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          document_id?: string
          id?: never
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_access_log_tenant_id_document_id_fkey"
            columns: ["tenant_id", "document_id"]
            isOneToOne: false
            referencedRelation: "patient_documents"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      evolution_note_addenda: {
        Row: {
          author_member: string
          author_user: string | null
          body: string
          created_at: string
          id: string
          note_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          author_member: string
          author_user?: string | null
          body: string
          created_at?: string
          id?: string
          note_id: string
          tenant_id: string
        }
        Update: {
          author_member?: string
          author_user?: string | null
          body?: string
          created_at?: string
          id?: string
          note_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "evolution_note_addenda_tenant_id_author_member_fkey"
            columns: ["tenant_id", "author_member"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "evolution_note_addenda_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evolution_note_addenda_tenant_id_note_id_fkey"
            columns: ["tenant_id", "note_id"]
            isOneToOne: false
            referencedRelation: "evolution_notes"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      evolution_notes: {
        Row: {
          appointment_id: string | null
          attended_at: string
          author_member: string
          author_user: string | null
          content: NonNullable<Json>
          content_sha256: string | null
          id: string
          patient_id: string
          seq: number
          signed_at: string | null
          signer_license: string | null
          signer_name: string | null
          status: string
          tenant_id: string
          treatment_id: string | null
          updated_at: string
          void_reason: string | null
          voided_at: string | null
        }
        ComputedFields: never
        Insert: {
          appointment_id?: string | null
          attended_at?: string
          author_member: string
          author_user?: string | null
          content?: NonNullable<Json>
          content_sha256?: string | null
          id?: string
          patient_id: string
          seq?: never
          signed_at?: string | null
          signer_license?: string | null
          signer_name?: string | null
          status?: string
          tenant_id: string
          treatment_id?: string | null
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
        }
        Update: {
          appointment_id?: string | null
          attended_at?: string
          author_member?: string
          author_user?: string | null
          content?: NonNullable<Json>
          content_sha256?: string | null
          id?: string
          patient_id?: string
          seq?: never
          signed_at?: string | null
          signer_license?: string | null
          signer_name?: string | null
          status?: string
          tenant_id?: string
          treatment_id?: string | null
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "evolution_notes_tenant_id_appointment_id_fkey"
            columns: ["tenant_id", "appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "evolution_notes_tenant_id_author_member_fkey"
            columns: ["tenant_id", "author_member"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "evolution_notes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evolution_notes_tenant_id_patient_id_fkey"
            columns: ["tenant_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "evolution_notes_tenant_id_treatment_id_fkey"
            columns: ["tenant_id", "treatment_id"]
            isOneToOne: false
            referencedRelation: "treatments"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      invitations: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          branch_ids: string[]
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          membership_id: string | null
          role: Database["public"]["Enums"]["tenant_role"]
          status: Database["public"]["Enums"]["invitation_status"]
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          branch_ids?: string[]
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          membership_id?: string | null
          role: Database["public"]["Enums"]["tenant_role"]
          status?: Database["public"]["Enums"]["invitation_status"]
          tenant_id: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          branch_ids?: string[]
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          membership_id?: string | null
          role?: Database["public"]["Enums"]["tenant_role"]
          status?: Database["public"]["Enums"]["invitation_status"]
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitations_membership_fk"
            columns: ["tenant_id", "membership_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "invitations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_activity: {
        Row: {
          actor_id: string | null
          body: string | null
          created_at: string
          from_status: Database["public"]["Enums"]["lead_status"] | null
          id: number
          kind: string
          lead_id: string
          tenant_id: string
          to_status: Database["public"]["Enums"]["lead_status"] | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          body?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["lead_status"] | null
          id?: never
          kind: string
          lead_id: string
          tenant_id: string
          to_status?: Database["public"]["Enums"]["lead_status"] | null
        }
        Update: {
          actor_id?: string | null
          body?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["lead_status"] | null
          id?: never
          kind?: string
          lead_id?: string
          tenant_id?: string
          to_status?: Database["public"]["Enums"]["lead_status"] | null
        }
        Relationships: [
          {
            foreignKeyName: "lead_activity_tenant_id_lead_id_fkey"
            columns: ["tenant_id", "lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      leads: {
        Row: {
          assigned_to: string | null
          converted_patient_id: string | null
          created_at: string
          created_by: string | null
          email: string | null
          first_response_at: string | null
          full_name: string
          id: string
          interest: string
          lost_reason: string | null
          notice_version: string
          phone_e164: string | null
          source: Database["public"]["Enums"]["patient_source"]
          status: Database["public"]["Enums"]["lead_status"]
          status_changed_at: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          converted_patient_id?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          first_response_at?: string | null
          full_name: string
          id?: string
          interest?: string
          lost_reason?: string | null
          notice_version: string
          phone_e164?: string | null
          source?: Database["public"]["Enums"]["patient_source"]
          status?: Database["public"]["Enums"]["lead_status"]
          status_changed_at?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          converted_patient_id?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          first_response_at?: string | null
          full_name?: string
          id?: string
          interest?: string
          lost_reason?: string | null
          notice_version?: string
          phone_e164?: string | null
          source?: Database["public"]["Enums"]["patient_source"]
          status?: Database["public"]["Enums"]["lead_status"]
          status_changed_at?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leads_tenant_id_assigned_to_fkey"
            columns: ["tenant_id", "assigned_to"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "leads_tenant_id_converted_patient_id_fkey"
            columns: ["tenant_id", "converted_patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "leads_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      membership_branches: {
        Row: {
          branch_id: string
          created_at: string
          membership_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          membership_id: string
          tenant_id: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          membership_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "membership_branches_tenant_id_branch_id_fkey"
            columns: ["tenant_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "membership_branches_tenant_id_membership_id_fkey"
            columns: ["tenant_id", "membership_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      memberships: {
        Row: {
          attends: boolean
          created_at: string
          display_name: string
          id: string
          role: Database["public"]["Enums"]["tenant_role"]
          status: Database["public"]["Enums"]["membership_status"]
          tenant_id: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          attends?: boolean
          created_at?: string
          display_name?: string
          id?: string
          role: Database["public"]["Enums"]["tenant_role"]
          status?: Database["public"]["Enums"]["membership_status"]
          tenant_id: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          attends?: boolean
          created_at?: string
          display_name?: string
          id?: string
          role?: Database["public"]["Enums"]["tenant_role"]
          status?: Database["public"]["Enums"]["membership_status"]
          tenant_id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "memberships_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          actor: string | null
          announcement_id: string | null
          appointment_id: string | null
          created_at: string
          event_id: string | null
          id: string
          kind: string
          lead_id: string | null
          notice_days: number | null
          opened_at: string | null
          pushed_at: string | null
          quote_id: string | null
          recipient: string
          ref_date: string | null
          task_id: string | null
          tenant_id: string
          ticket_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          announcement_id?: string | null
          appointment_id?: string | null
          created_at?: string
          event_id?: string | null
          id?: string
          kind: string
          lead_id?: string | null
          notice_days?: number | null
          opened_at?: string | null
          pushed_at?: string | null
          quote_id?: string | null
          recipient: string
          ref_date?: string | null
          task_id?: string | null
          tenant_id: string
          ticket_id?: string | null
        }
        Update: {
          actor?: string | null
          announcement_id?: string | null
          appointment_id?: string | null
          created_at?: string
          event_id?: string | null
          id?: string
          kind?: string
          lead_id?: string | null
          notice_days?: number | null
          opened_at?: string | null
          pushed_at?: string | null
          quote_id?: string | null
          recipient?: string
          ref_date?: string | null
          task_id?: string | null
          tenant_id?: string
          ticket_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_appointment_fkey"
            columns: ["tenant_id", "appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "notifications_event_fkey"
            columns: ["tenant_id", "event_id"]
            isOneToOne: false
            referencedRelation: "calendar_events"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "notifications_lead_fk"
            columns: ["tenant_id", "lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "notifications_tenant_id_actor_fkey"
            columns: ["tenant_id", "actor"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "notifications_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_tenant_id_quote_id_fkey"
            columns: ["tenant_id", "quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "notifications_tenant_id_recipient_fkey"
            columns: ["tenant_id", "recipient"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "notifications_tenant_id_task_id_fkey"
            columns: ["tenant_id", "task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "notifications_ticket_fkey"
            columns: ["tenant_id", "ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      odontogram_entries: {
        Row: {
          condition: string
          done_at: string | null
          done_member: string | null
          evolution_note_id: string | null
          id: string
          layer: string
          patient_id: string
          recorded_at: string
          recorded_by: string | null
          recorded_member: string | null
          reopen_reason: string | null
          reopened_at: string | null
          reopened_member: string | null
          seq: number
          status: string
          surface: string | null
          tenant_id: string
          tooth: number
          treatment_id: string | null
          void_reason: string | null
          voided_at: string | null
          voided_member: string | null
        }
        ComputedFields: never
        Insert: {
          condition: string
          done_at?: string | null
          done_member?: string | null
          evolution_note_id?: string | null
          id?: string
          layer: string
          patient_id: string
          recorded_at?: string
          recorded_by?: string | null
          recorded_member?: string | null
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_member?: string | null
          seq?: never
          status?: string
          surface?: string | null
          tenant_id: string
          tooth: number
          treatment_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_member?: string | null
        }
        Update: {
          condition?: string
          done_at?: string | null
          done_member?: string | null
          evolution_note_id?: string | null
          id?: string
          layer?: string
          patient_id?: string
          recorded_at?: string
          recorded_by?: string | null
          recorded_member?: string | null
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_member?: string | null
          seq?: never
          status?: string
          surface?: string | null
          tenant_id?: string
          tooth?: number
          treatment_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_member?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "odontogram_entries_done_member_fk"
            columns: ["tenant_id", "done_member"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "odontogram_entries_note_fk"
            columns: ["tenant_id", "evolution_note_id"]
            isOneToOne: false
            referencedRelation: "evolution_notes"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "odontogram_entries_reopened_member_fk"
            columns: ["tenant_id", "reopened_member"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "odontogram_entries_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "odontogram_entries_tenant_id_patient_id_fkey"
            columns: ["tenant_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "odontogram_entries_tenant_id_recorded_member_fkey"
            columns: ["tenant_id", "recorded_member"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "odontogram_entries_tenant_id_treatment_id_fkey"
            columns: ["tenant_id", "treatment_id"]
            isOneToOne: false
            referencedRelation: "treatments"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "odontogram_entries_tenant_id_voided_member_fkey"
            columns: ["tenant_id", "voided_member"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      patient_access_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          id: number
          patient_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          id?: never
          patient_id: string
          tenant_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          id?: never
          patient_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "patient_access_log_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_access_log_tenant_id_patient_id_fkey"
            columns: ["tenant_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      patient_consents: {
        Row: {
          id: string
          method: Database["public"]["Enums"]["consent_method"]
          notice_version: string
          patient_id: string
          recorded_at: string
          recorded_by: string | null
          signature_id: string | null
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          method: Database["public"]["Enums"]["consent_method"]
          notice_version: string
          patient_id: string
          recorded_at?: string
          recorded_by?: string | null
          signature_id?: string | null
          tenant_id: string
        }
        Update: {
          id?: string
          method?: Database["public"]["Enums"]["consent_method"]
          notice_version?: string
          patient_id?: string
          recorded_at?: string
          recorded_by?: string | null
          signature_id?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "patient_consents_signature_fkey"
            columns: ["tenant_id", "signature_id"]
            isOneToOne: false
            referencedRelation: "signatures"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "patient_consents_tenant_id_patient_id_fkey"
            columns: ["tenant_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      patient_documents: {
        Row: {
          archived_at: string | null
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["document_kind"]
          mime: string
          name: string
          patient_id: string
          retain_until: string
          size_bytes: number
          storage_path: string
          tenant_id: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          id?: string
          kind: Database["public"]["Enums"]["document_kind"]
          mime: string
          name: string
          patient_id: string
          retain_until?: string
          size_bytes: number
          storage_path: string
          tenant_id: string
          uploaded_by?: string | null
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["document_kind"]
          mime?: string
          name?: string
          patient_id?: string
          retain_until?: string
          size_bytes?: number
          storage_path?: string
          tenant_id?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "patient_documents_tenant_id_patient_id_fkey"
            columns: ["tenant_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      patient_notes: {
        Row: {
          author_id: string | null
          body: string
          created_at: string
          id: string
          patient_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          body: string
          created_at?: string
          id?: string
          patient_id: string
          tenant_id: string
        }
        Update: {
          author_id?: string | null
          body?: string
          created_at?: string
          id?: string
          patient_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "patient_notes_tenant_id_patient_id_fkey"
            columns: ["tenant_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      patients: {
        Row: {
          address: string | null
          archived_at: string | null
          birth_date: string | null
          created_at: string
          created_by: string | null
          curp: string | null
          email: string | null
          emergency_name: string | null
          emergency_phone: string | null
          full_name: string
          guardian_name: string | null
          guardian_phone: string | null
          guardian_relationship: string | null
          id: string
          marital_status: string | null
          occupation: string | null
          phone_e164: string | null
          primary_doctor_id: string | null
          record_number: number
          sex: Database["public"]["Enums"]["patient_sex"] | null
          source: Database["public"]["Enums"]["patient_source"]
          tags: string[]
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          archived_at?: string | null
          birth_date?: string | null
          created_at?: string
          created_by?: string | null
          curp?: string | null
          email?: string | null
          emergency_name?: string | null
          emergency_phone?: string | null
          full_name: string
          guardian_name?: string | null
          guardian_phone?: string | null
          guardian_relationship?: string | null
          id?: string
          marital_status?: string | null
          occupation?: string | null
          phone_e164?: string | null
          primary_doctor_id?: string | null
          record_number: number
          sex?: Database["public"]["Enums"]["patient_sex"] | null
          source?: Database["public"]["Enums"]["patient_source"]
          tags?: string[]
          tenant_id: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          archived_at?: string | null
          birth_date?: string | null
          created_at?: string
          created_by?: string | null
          curp?: string | null
          email?: string | null
          emergency_name?: string | null
          emergency_phone?: string | null
          full_name?: string
          guardian_name?: string | null
          guardian_phone?: string | null
          guardian_relationship?: string | null
          id?: string
          marital_status?: string | null
          occupation?: string | null
          phone_e164?: string | null
          primary_doctor_id?: string | null
          record_number?: number
          sex?: Database["public"]["Enums"]["patient_sex"] | null
          source?: Database["public"]["Enums"]["patient_source"]
          tags?: string[]
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "patients_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patients_tenant_id_primary_doctor_id_fkey"
            columns: ["tenant_id", "primary_doctor_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      payment_allocations: {
        Row: {
          amount: number
          applied_at: string
          created_by: string | null
          doctor_id: string | null
          id: string
          patient_id: string
          payment_id: string
          quote_id: string
          source: string
          tenant_id: string
          voided_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          applied_at?: string
          created_by?: string | null
          doctor_id?: string | null
          id?: string
          patient_id: string
          payment_id: string
          quote_id: string
          source: string
          tenant_id: string
          voided_at?: string | null
        }
        Update: {
          amount?: number
          applied_at?: string
          created_by?: string | null
          doctor_id?: string | null
          id?: string
          patient_id?: string
          payment_id?: string
          quote_id?: string
          source?: string
          tenant_id?: string
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_allocations_tenant_id_doctor_id_fkey"
            columns: ["tenant_id", "doctor_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "payment_allocations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_allocations_tenant_id_patient_id_fkey"
            columns: ["tenant_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "payment_allocations_tenant_id_payment_id_fkey"
            columns: ["tenant_id", "payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "payment_allocations_tenant_id_quote_id_fkey"
            columns: ["tenant_id", "quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          created_at: string
          doctor_id: string | null
          folio: number
          id: string
          method: Database["public"]["Enums"]["payment_method"]
          notes: string | null
          paid_at: string
          patient_id: string
          quote_id: string | null
          reference: string | null
          registered_by: string | null
          tenant_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          doctor_id?: string | null
          folio: number
          id?: string
          method: Database["public"]["Enums"]["payment_method"]
          notes?: string | null
          paid_at?: string
          patient_id: string
          quote_id?: string | null
          reference?: string | null
          registered_by?: string | null
          tenant_id: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          doctor_id?: string | null
          folio?: number
          id?: string
          method?: Database["public"]["Enums"]["payment_method"]
          notes?: string | null
          paid_at?: string
          patient_id?: string
          quote_id?: string | null
          reference?: string | null
          registered_by?: string | null
          tenant_id?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_tenant_id_doctor_id_fkey"
            columns: ["tenant_id", "doctor_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "payments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_tenant_id_patient_id_fkey"
            columns: ["tenant_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "payments_tenant_id_quote_id_fkey"
            columns: ["tenant_id", "quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      perio_entries: {
        Row: {
          bleeding: boolean
          id: string
          mobility: number
          patient_id: string
          probing_max_mm: number
          recorded_at: string
          recorded_by: string | null
          recorded_member: string | null
          seq: number
          tenant_id: string
          tooth: number
        }
        ComputedFields: never
        Insert: {
          bleeding: boolean
          id?: string
          mobility: number
          patient_id: string
          probing_max_mm: number
          recorded_at?: string
          recorded_by?: string | null
          recorded_member?: string | null
          seq?: never
          tenant_id: string
          tooth: number
        }
        Update: {
          bleeding?: boolean
          id?: string
          mobility?: number
          patient_id?: string
          probing_max_mm?: number
          recorded_at?: string
          recorded_by?: string | null
          recorded_member?: string | null
          seq?: never
          tenant_id?: string
          tooth?: number
        }
        Relationships: [
          {
            foreignKeyName: "perio_entries_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "perio_entries_tenant_id_patient_id_fkey"
            columns: ["tenant_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "perio_entries_tenant_id_recorded_member_fkey"
            columns: ["tenant_id", "recorded_member"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      platform_notifications: {
        Row: {
          created_at: string
          id: string
          kind: string
          opened_at: string | null
          pushed_at: string | null
          recipient: string
          ref_date: string | null
          tenant_id: string | null
          ticket_id: string | null
          visitor_chat_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          opened_at?: string | null
          pushed_at?: string | null
          recipient: string
          ref_date?: string | null
          tenant_id?: string | null
          ticket_id?: string | null
          visitor_chat_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          opened_at?: string | null
          pushed_at?: string | null
          recipient?: string
          ref_date?: string | null
          tenant_id?: string | null
          ticket_id?: string | null
          visitor_chat_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "platform_notifications_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_notifications_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      privacy_notices: {
        Row: {
          created_at: string
          id: string
          is_current: boolean
          is_draft: boolean
          published_at: string
          title: string
          url_path: string
          version: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_current?: boolean
          is_draft?: boolean
          published_at?: string
          title: string
          url_path?: string
          version: string
        }
        Update: {
          created_at?: string
          id?: string
          is_current?: boolean
          is_draft?: boolean
          published_at?: string
          title?: string
          url_path?: string
          version?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_path: string | null
          created_at: string
          full_name: string
          id: string
          phone_e164: string | null
          professional_license: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_path?: string | null
          created_at?: string
          full_name?: string
          id: string
          phone_e164?: string | null
          professional_license?: string | null
          title?: string
          updated_at?: string
        }
        Update: {
          avatar_path?: string | null
          created_at?: string
          full_name?: string
          id?: string
          phone_e164?: string | null
          professional_license?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      public_profile_doctors: {
        Row: {
          membership_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          membership_id: string
          tenant_id: string
        }
        Update: {
          membership_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "public_profile_doctors_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["tenant_id"]
          },
          {
            foreignKeyName: "public_profile_doctors_tenant_id_membership_id_fkey"
            columns: ["tenant_id", "membership_id"]
            isOneToOne: true
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      public_profile_treatments: {
        Row: {
          tenant_id: string
          treatment_id: string
        }
        ComputedFields: never
        Insert: {
          tenant_id: string
          treatment_id: string
        }
        Update: {
          tenant_id?: string
          treatment_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "public_profile_treatments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["tenant_id"]
          },
          {
            foreignKeyName: "public_profile_treatments_tenant_id_treatment_id_fkey"
            columns: ["tenant_id", "treatment_id"]
            isOneToOne: true
            referencedRelation: "treatments"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      public_profiles: {
        Row: {
          about: string
          created_at: string
          header_branch_id: string | null
          is_published: boolean
          published_at: string | null
          show_prices: boolean
          show_whatsapp: boolean
          social: NonNullable<Json>
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          about?: string
          created_at?: string
          header_branch_id?: string | null
          is_published?: boolean
          published_at?: string | null
          show_prices?: boolean
          show_whatsapp?: boolean
          social?: NonNullable<Json>
          tenant_id: string
          updated_at?: string
        }
        Update: {
          about?: string
          created_at?: string
          header_branch_id?: string | null
          is_published?: boolean
          published_at?: string | null
          show_prices?: boolean
          show_whatsapp?: boolean
          social?: NonNullable<Json>
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "public_profiles_header_branch_fk"
            columns: ["tenant_id", "header_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "public_profiles_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_followups: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          note: string
          patient_id: string
          quote_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          note: string
          patient_id: string
          quote_id: string
          tenant_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string
          patient_id?: string
          quote_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quote_followups_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_followups_tenant_id_patient_id_fkey"
            columns: ["tenant_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "quote_followups_tenant_id_quote_id_fkey"
            columns: ["tenant_id", "quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      quote_items: {
        Row: {
          concept: string
          id: string
          note: string
          position: number
          quantity: number
          quote_id: string
          tenant_id: string
          treatment_id: string | null
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          concept: string
          id?: string
          note?: string
          position: number
          quantity?: number
          quote_id: string
          tenant_id: string
          treatment_id?: string | null
          unit_price: number
        }
        Update: {
          concept?: string
          id?: string
          note?: string
          position?: number
          quantity?: number
          quote_id?: string
          tenant_id?: string
          treatment_id?: string | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "quote_items_tenant_id_quote_id_fkey"
            columns: ["tenant_id", "quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "quote_items_tenant_id_treatment_id_fkey"
            columns: ["tenant_id", "treatment_id"]
            isOneToOne: false
            referencedRelation: "treatments"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      quote_plan_entries: {
        Row: {
          created_at: string
          entry_id: string
          quote_id: string
          quote_item_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entry_id: string
          quote_id: string
          quote_item_id: string
          tenant_id: string
        }
        Update: {
          created_at?: string
          entry_id?: string
          quote_id?: string
          quote_item_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quote_plan_entries_tenant_id_entry_id_fkey"
            columns: ["tenant_id", "entry_id"]
            isOneToOne: false
            referencedRelation: "odontogram_entries"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "quote_plan_entries_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_plan_entries_tenant_id_quote_id_fkey"
            columns: ["tenant_id", "quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "quote_plan_entries_tenant_id_quote_item_id_fkey"
            columns: ["tenant_id", "quote_item_id"]
            isOneToOne: false
            referencedRelation: "quote_items"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      quotes: {
        Row: {
          attended_by: string | null
          created_at: string
          created_by: string | null
          doctor_id: string | null
          down_payment: number
          folio: number
          id: string
          installments: number
          last_followup_at: string | null
          lost_reason: string | null
          notes: string | null
          patient_id: string
          sent_at: string | null
          status: Database["public"]["Enums"]["quote_status"]
          status_changed_at: string
          tenant_id: string
          title: string
          total: number
          updated_at: string
          valid_until: string
        }
        ComputedFields: never
        Insert: {
          attended_by?: string | null
          created_at?: string
          created_by?: string | null
          doctor_id?: string | null
          down_payment?: number
          folio: number
          id?: string
          installments?: number
          last_followup_at?: string | null
          lost_reason?: string | null
          notes?: string | null
          patient_id: string
          sent_at?: string | null
          status?: Database["public"]["Enums"]["quote_status"]
          status_changed_at?: string
          tenant_id: string
          title?: string
          total?: number
          updated_at?: string
          valid_until?: string
        }
        Update: {
          attended_by?: string | null
          created_at?: string
          created_by?: string | null
          doctor_id?: string | null
          down_payment?: number
          folio?: number
          id?: string
          installments?: number
          last_followup_at?: string | null
          lost_reason?: string | null
          notes?: string | null
          patient_id?: string
          sent_at?: string | null
          status?: Database["public"]["Enums"]["quote_status"]
          status_changed_at?: string
          tenant_id?: string
          title?: string
          total?: number
          updated_at?: string
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "quotes_attended_by_fk"
            columns: ["tenant_id", "attended_by"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "quotes_tenant_id_doctor_id_fkey"
            columns: ["tenant_id", "doctor_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "quotes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_tenant_id_patient_id_fkey"
            columns: ["tenant_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      signatures: {
        Row: {
          device: string | null
          id: string
          image: string
          ip: string | null
          patient_id: string
          purpose: string
          recorded_by: string | null
          sha256: string
          signed_at: string
          signer_kind: string
          signer_license: string | null
          signer_member: string | null
          signer_name: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          device?: string | null
          id?: string
          image: string
          ip?: string | null
          patient_id: string
          purpose: string
          recorded_by?: string | null
          sha256: string
          signed_at?: string
          signer_kind: string
          signer_license?: string | null
          signer_member?: string | null
          signer_name: string
          tenant_id: string
        }
        Update: {
          device?: string | null
          id?: string
          image?: string
          ip?: string | null
          patient_id?: string
          purpose?: string
          recorded_by?: string | null
          sha256?: string
          signed_at?: string
          signer_kind?: string
          signer_license?: string | null
          signer_member?: string | null
          signer_name?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "signatures_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "signatures_tenant_id_patient_id_fkey"
            columns: ["tenant_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "signatures_tenant_id_signer_member_fkey"
            columns: ["tenant_id", "signer_member"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      support_attachments: {
        Row: {
          created_at: string
          id: string
          message_id: string
          mime: string
          size_bytes: number
          storage_path: string
          tenant_id: string
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message_id: string
          mime: string
          size_bytes: number
          storage_path: string
          tenant_id: string
          ticket_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message_id?: string
          mime?: string
          size_bytes?: number
          storage_path?: string
          tenant_id?: string
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_attachments_tenant_id_message_id_fkey"
            columns: ["tenant_id", "message_id"]
            isOneToOne: false
            referencedRelation: "support_messages"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "support_attachments_tenant_id_ticket_id_fkey"
            columns: ["tenant_id", "ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      support_messages: {
        Row: {
          author: string | null
          body: string
          created_at: string
          from_platform: boolean
          id: string
          tenant_id: string
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          body: string
          created_at?: string
          from_platform?: boolean
          id?: string
          tenant_id: string
          ticket_id: string
        }
        Update: {
          author?: string | null
          body?: string
          created_at?: string
          from_platform?: boolean
          id?: string
          tenant_id?: string
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_messages_tenant_id_ticket_id_fkey"
            columns: ["tenant_id", "ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          kind: string
          last_from: string
          last_message_at: string
          number: number
          status: string
          subject: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          last_from?: string
          last_message_at?: string
          number?: never
          status?: string
          subject: string
          tenant_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          last_from?: string
          last_message_at?: string
          number?: never
          status?: string
          subject?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_tickets_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          appointment_day: string | null
          appointment_id: string | null
          assigned_to: string
          created_at: string
          created_by: string | null
          done_at: string | null
          done_by: string | null
          due_date: string
          due_time: string | null
          id: string
          lead_id: string | null
          note: string | null
          origin: string
          patient_id: string | null
          quote_id: string | null
          remind_minutes: number | null
          schedule_set_at: string
          seen_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          status_note: string | null
          tenant_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appointment_day?: string | null
          appointment_id?: string | null
          assigned_to: string
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          done_by?: string | null
          due_date: string
          due_time?: string | null
          id?: string
          lead_id?: string | null
          note?: string | null
          origin?: string
          patient_id?: string | null
          quote_id?: string | null
          remind_minutes?: number | null
          schedule_set_at?: string
          seen_at?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          status_note?: string | null
          tenant_id: string
          title: string
          updated_at?: string
        }
        Update: {
          appointment_day?: string | null
          appointment_id?: string | null
          assigned_to?: string
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          done_by?: string | null
          due_date?: string
          due_time?: string | null
          id?: string
          lead_id?: string | null
          note?: string | null
          origin?: string
          patient_id?: string | null
          quote_id?: string | null
          remind_minutes?: number | null
          schedule_set_at?: string
          seen_at?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          status_note?: string | null
          tenant_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_appointment_fk"
            columns: ["tenant_id", "appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "tasks_tenant_id_assigned_to_fkey"
            columns: ["tenant_id", "assigned_to"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "tasks_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_tenant_id_lead_id_fkey"
            columns: ["tenant_id", "lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "tasks_tenant_id_patient_id_fkey"
            columns: ["tenant_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "tasks_tenant_id_quote_id_fkey"
            columns: ["tenant_id", "quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      tenants: {
        Row: {
          brand_color: string
          city: string
          commission_period: string
          created_at: string
          created_by: string | null
          display_name: string
          extra_branches: number
          extra_doctors: number
          id: string
          kind: Database["public"]["Enums"]["tenant_kind"]
          logo_path: string | null
          notes_read_admin: boolean
          notes_read_reception: boolean
          onboarding_state: NonNullable<Json>
          owner_display_name: string
          owner_title: string
          patient_notice_version: string
          payment_seq: number
          quote_seq: number
          record_seq: number
          slug: string
          status: Database["public"]["Enums"]["tenant_status"]
          trial_ends_at: string | null
          updated_at: string
          whatsapp_e164: string | null
        }
        ComputedFields: never
        Insert: {
          brand_color?: string
          city?: string
          commission_period?: string
          created_at?: string
          created_by?: string | null
          display_name: string
          extra_branches?: number
          extra_doctors?: number
          id?: string
          kind: Database["public"]["Enums"]["tenant_kind"]
          logo_path?: string | null
          notes_read_admin?: boolean
          notes_read_reception?: boolean
          onboarding_state?: NonNullable<Json>
          owner_display_name?: string
          owner_title?: string
          patient_notice_version?: string
          payment_seq?: number
          quote_seq?: number
          record_seq?: number
          slug: string
          status?: Database["public"]["Enums"]["tenant_status"]
          trial_ends_at?: string | null
          updated_at?: string
          whatsapp_e164?: string | null
        }
        Update: {
          brand_color?: string
          city?: string
          commission_period?: string
          created_at?: string
          created_by?: string | null
          display_name?: string
          extra_branches?: number
          extra_doctors?: number
          id?: string
          kind?: Database["public"]["Enums"]["tenant_kind"]
          logo_path?: string | null
          notes_read_admin?: boolean
          notes_read_reception?: boolean
          onboarding_state?: NonNullable<Json>
          owner_display_name?: string
          owner_title?: string
          patient_notice_version?: string
          payment_seq?: number
          quote_seq?: number
          record_seq?: number
          slug?: string
          status?: Database["public"]["Enums"]["tenant_status"]
          trial_ends_at?: string | null
          updated_at?: string
          whatsapp_e164?: string | null
        }
        Relationships: []
      }
      treatments: {
        Row: {
          category: string
          created_at: string
          duration_minutes: number | null
          id: string
          is_active: boolean
          name: string
          price_mxn: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          duration_minutes?: number | null
          id?: string
          is_active?: boolean
          name: string
          price_mxn: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          duration_minutes?: number | null
          id?: string
          is_active?: boolean
          name?: string
          price_mxn?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "treatments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_my_invitations: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      accept_privacy_notice: {
        Args: {
          p_source?: Database["public"]["Enums"]["consent_source"]
          p_version: string
        }
        Returns: {
          accepted_at: string
          id: number
          notice_id: string
          source: Database["public"]["Enums"]["consent_source"]
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "account_consents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      add_evolution_addendum: {
        Args: { p_body: string; p_note: string }
        Returns: Json
      }
      add_lead_note: {
        Args: { p_body: string; p_lead: string }
        Returns: undefined
      }
      add_patient_note: {
        Args: { p_body: string; p_patient: string }
        Returns: {
          author_id: string | null
          body: string
          created_at: string
          id: string
          patient_id: string
          tenant_id: string
        }
        SetofOptions: {
          from: "*"
          to: "patient_notes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_set_tenant_status: {
        Args: {
          p_reason: string
          p_status: Database["public"]["Enums"]["tenant_status"]
          p_tenant: string
        }
        Returns: {
          brand_color: string
          city: string
          commission_period: string
          created_at: string
          created_by: string | null
          display_name: string
          extra_branches: number
          extra_doctors: number
          id: string
          kind: Database["public"]["Enums"]["tenant_kind"]
          logo_path: string | null
          notes_read_admin: boolean
          notes_read_reception: boolean
          onboarding_state: NonNullable<Json>
          owner_display_name: string
          owner_title: string
          patient_notice_version: string
          payment_seq: number
          quote_seq: number
          record_seq: number
          slug: string
          status: Database["public"]["Enums"]["tenant_status"]
          trial_ends_at: string | null
          updated_at: string
          whatsapp_e164: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tenants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      am_i_platform_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      appointment_alert_flags: {
        Args: { p_patients: string[] }
        Returns: {
          patient_id: string
          validated: boolean
        }[]
      }
      archive_announcement: { Args: { p_id: string }; Returns: undefined }
      attach_support_files: {
        Args: { p_message: string; p_paths: string[] }
        Returns: number
      }
      authorize_document_access: {
        Args: { p_action: string; p_document: string }
        Returns: Json
      }
      claim_push: { Args: { p_now?: string; p_secret: string }; Returns: Json }
      clinical_exam: { Args: { p_patient: string }; Returns: Json }
      clinical_exam_version: {
        Args: { p_patient: string; p_version: number }
        Returns: Json
      }
      clinical_history: { Args: { p_patient: string }; Returns: Json }
      clinical_history_print: { Args: { p_patient: string }; Returns: Json }
      clinical_history_signatures: {
        Args: { p_patient: string }
        Returns: Json
      }
      clinical_history_version: {
        Args: { p_patient: string; p_version: number }
        Returns: Json
      }
      commission_lines: {
        Args: {
          p_doctor: string
          p_from: string
          p_limit?: number
          p_offset?: number
          p_to: string
        }
        Returns: Json
      }
      commission_summary: {
        Args: { p_from: string; p_tenant: string; p_to: string }
        Returns: {
          collected: number
          commission: number
          doctor_id: string
          full_name: string
          last_paid_at: string
          paid: number
          patients: number
          pending: number
          percent: number
          rent_amount: number
          rent_due: number
          role: Database["public"]["Enums"]["tenant_role"]
          scheme_kind: Database["public"]["Enums"]["commission_kind"]
        }[]
      }
      convert_lead: {
        Args: {
          p_birth_date?: string
          p_consent_method?: Database["public"]["Enums"]["consent_method"]
          p_consent_signature?: string
          p_consent_signer?: string
          p_consent_signer_name?: string
          p_lead: string
          p_patient?: string
          p_primary_doctor?: string
        }
        Returns: {
          address: string | null
          archived_at: string | null
          birth_date: string | null
          created_at: string
          created_by: string | null
          curp: string | null
          email: string | null
          emergency_name: string | null
          emergency_phone: string | null
          full_name: string
          guardian_name: string | null
          guardian_phone: string | null
          guardian_relationship: string | null
          id: string
          marital_status: string | null
          occupation: string | null
          phone_e164: string | null
          primary_doctor_id: string | null
          record_number: number
          sex: Database["public"]["Enums"]["patient_sex"] | null
          source: Database["public"]["Enums"]["patient_source"]
          tags: string[]
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "patients"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_announcement: {
        Args: {
          p_body: string
          p_ends_on?: string
          p_link?: string
          p_tenant: string
          p_title: string
        }
        Returns: Json
      }
      create_appointment: {
        Args: {
          p_branch: string
          p_chair: string
          p_doctor: string
          p_ends_at: string
          p_kind?: Database["public"]["Enums"]["appointment_kind"]
          p_notes?: string
          p_patient: string
          p_starts_at: string
          p_treatment?: string
        }
        Returns: {
          branch_id: string
          cancel_reason: string | null
          chair_id: string
          created_at: string
          created_by: string | null
          doctor_id: string
          ends_at: string
          id: string
          kind: Database["public"]["Enums"]["appointment_kind"]
          lead_id: string | null
          notes: string | null
          patient_id: string | null
          remind_minutes: number | null
          remind_set_at: string
          starts_at: string
          status: Database["public"]["Enums"]["appointment_status"]
          tenant_id: string
          treatment_id: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "appointments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_arco_request: {
        Args: {
          p_channel: string
          p_details?: string
          p_patient: string
          p_received_on: string
          p_right: Database["public"]["Enums"]["arco_right"]
        }
        Returns: string
      }
      create_branch: {
        Args: { p_address?: string; p_name: string; p_tenant: string }
        Returns: {
          address: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          opening_hours: NonNullable<Json>
          tenant_id: string
          timezone: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "branches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_chair: {
        Args: { p_branch: string; p_name: string }
        Returns: {
          branch_id: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "chairs"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_doctor: {
        Args: {
          p_color?: string
          p_name: string
          p_phone?: string
          p_role?: Database["public"]["Enums"]["tenant_role"]
          p_specialty?: string
          p_tenant: string
        }
        Returns: {
          attends: boolean
          created_at: string
          display_name: string
          id: string
          role: Database["public"]["Enums"]["tenant_role"]
          status: Database["public"]["Enums"]["membership_status"]
          tenant_id: string
          updated_at: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "memberships"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_event: {
        Args: {
          p_all_day?: boolean
          p_branch: string
          p_ends_at: string
          p_for_team?: boolean
          p_kind?: Database["public"]["Enums"]["event_kind"]
          p_member?: string
          p_notes?: string
          p_repeat?: string
          p_repeat_until?: string
          p_starts_at: string
          p_title: string
        }
        Returns: Json
      }
      create_invitation: {
        Args: {
          p_branch_ids?: string[]
          p_email: string
          p_membership?: string
          p_role: Database["public"]["Enums"]["tenant_role"]
          p_tenant: string
        }
        Returns: {
          accepted_at: string | null
          accepted_by: string | null
          branch_ids: string[]
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          membership_id: string | null
          role: Database["public"]["Enums"]["tenant_role"]
          status: Database["public"]["Enums"]["invitation_status"]
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "invitations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_lead: {
        Args: {
          p_assigned_to?: string
          p_email?: string
          p_full_name: string
          p_interest?: string
          p_notice_shared: boolean
          p_phone_e164?: string
          p_source?: Database["public"]["Enums"]["patient_source"]
          p_tenant: string
        }
        Returns: {
          assigned_to: string | null
          converted_patient_id: string | null
          created_at: string
          created_by: string | null
          email: string | null
          first_response_at: string | null
          full_name: string
          id: string
          interest: string
          lost_reason: string | null
          notice_version: string
          phone_e164: string | null
          source: Database["public"]["Enums"]["patient_source"]
          status: Database["public"]["Enums"]["lead_status"]
          status_changed_at: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "leads"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_lead_appointment: {
        Args: {
          p_branch: string
          p_chair: string
          p_doctor: string
          p_ends_at: string
          p_lead: string
          p_notes?: string
          p_starts_at: string
          p_treatment?: string
        }
        Returns: {
          branch_id: string
          cancel_reason: string | null
          chair_id: string
          created_at: string
          created_by: string | null
          doctor_id: string
          ends_at: string
          id: string
          kind: Database["public"]["Enums"]["appointment_kind"]
          lead_id: string | null
          notes: string | null
          patient_id: string | null
          remind_minutes: number | null
          remind_set_at: string
          starts_at: string
          status: Database["public"]["Enums"]["appointment_status"]
          tenant_id: string
          treatment_id: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "appointments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_patient: {
        Args: {
          p_birth_date?: string
          p_consent_method: Database["public"]["Enums"]["consent_method"]
          p_consent_signature?: string
          p_consent_signer?: string
          p_consent_signer_name?: string
          p_email?: string
          p_full_name: string
          p_phone_e164?: string
          p_primary_doctor?: string
          p_source?: Database["public"]["Enums"]["patient_source"]
          p_tags?: string[]
          p_tenant: string
        }
        Returns: {
          address: string | null
          archived_at: string | null
          birth_date: string | null
          created_at: string
          created_by: string | null
          curp: string | null
          email: string | null
          emergency_name: string | null
          emergency_phone: string | null
          full_name: string
          guardian_name: string | null
          guardian_phone: string | null
          guardian_relationship: string | null
          id: string
          marital_status: string | null
          occupation: string | null
          phone_e164: string | null
          primary_doctor_id: string | null
          record_number: number
          sex: Database["public"]["Enums"]["patient_sex"] | null
          source: Database["public"]["Enums"]["patient_source"]
          tags: string[]
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "patients"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_support_ticket: {
        Args: {
          p_body: string
          p_kind: string
          p_subject: string
          p_tenant: string
        }
        Returns: Json
      }
      create_task: {
        Args: {
          p_assigned_to?: string
          p_due_date: string
          p_due_time?: string
          p_lead?: string
          p_note?: string
          p_patient?: string
          p_quote?: string
          p_tenant: string
          p_title: string
        }
        Returns: {
          appointment_day: string | null
          appointment_id: string | null
          assigned_to: string
          created_at: string
          created_by: string | null
          done_at: string | null
          done_by: string | null
          due_date: string
          due_time: string | null
          id: string
          lead_id: string | null
          note: string | null
          origin: string
          patient_id: string | null
          quote_id: string | null
          remind_minutes: number | null
          schedule_set_at: string
          seen_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          status_note: string | null
          tenant_id: string
          title: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_tenant: {
        Args: {
          p_brand_color?: string
          p_city?: string
          p_display_name: string
          p_kind: Database["public"]["Enums"]["tenant_kind"]
          p_owner_display_name?: string
          p_owner_title?: string
          p_referred_by?: string
          p_slug: string
          p_whatsapp_e164?: string
        }
        Returns: {
          brand_color: string
          city: string
          commission_period: string
          created_at: string
          created_by: string | null
          display_name: string
          extra_branches: number
          extra_doctors: number
          id: string
          kind: Database["public"]["Enums"]["tenant_kind"]
          logo_path: string | null
          notes_read_admin: boolean
          notes_read_reception: boolean
          onboarding_state: NonNullable<Json>
          owner_display_name: string
          owner_title: string
          patient_notice_version: string
          payment_seq: number
          quote_seq: number
          record_seq: number
          slug: string
          status: Database["public"]["Enums"]["tenant_status"]
          trial_ends_at: string | null
          updated_at: string
          whatsapp_e164: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tenants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      delete_event: {
        Args: { p_event: string; p_scope?: string }
        Returns: number
      }
      // ⚠️ PROVISIONAL: 0065 sin aplicar.
      delete_lead: { Args: { p_lead: string; p_reason: string }; Returns: undefined }
      delete_task: { Args: { p_task: string }; Returns: undefined }
      discard_evolution_note: {
        Args: { p_note: string; p_reason: string }
        Returns: undefined
      }
      doctor_history: {
        Args: { p_doctor: string; p_from: string; p_to: string }
        Returns: Json
      }
      doctor_quote_report: {
        Args: { p_from: string; p_tenant: string; p_to: string }
        Returns: {
          accepted: number
          accepted_amount: number
          doctor_id: string
          full_name: string
          lost: number
          lost_amount: number
          presented: number
          presented_amount: number
          role: Database["public"]["Enums"]["tenant_role"]
          unfinished: number
          unfinished_amount: number
          waiting: number
          waiting_amount: number
        }[]
      }
      drop_push_subscriptions: { Args: { p_ids: string[] }; Returns: undefined }
      event_appointment_conflicts: {
        Args: {
          p_all_day?: boolean
          p_branch: string
          p_ends_at: string
          p_for_team?: boolean
          p_member?: string
          p_repeat?: string
          p_repeat_until?: string
          p_starts_at: string
        }
        Returns: {
          doctor_name: string
          ends_at: string
          id: string
          patient_name: string
          starts_at: string
          status: Database["public"]["Enums"]["appointment_status"]
        }[]
      }
      evolution_notes: {
        Args: { p_before?: number; p_limit?: number; p_patient: string }
        Returns: Json
      }
      export_patient_data: { Args: { p_patient: string }; Returns: Json }
      get_announcement: {
        Args: { p_id: string; p_tenant: string }
        Returns: Json
      }
      get_public_profile: { Args: { p_tenant: string }; Returns: Json }
      get_support_ticket: { Args: { p_ticket: string }; Returns: Json }
      has_push_subscription: { Args: { p_endpoint: string }; Returns: boolean }
      lead_patient_matches: {
        Args: { p_lead: string }
        Returns: {
          email: string
          full_name: string
          id: string
          phone_e164: string
        }[]
      }
      lead_stats: { Args: { p_since: string; p_tenant: string }; Returns: Json }
      list_agenda_tasks: {
        Args: { p_from: string; p_tenant: string; p_to: string }
        Returns: Json
      }
      list_announcements: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_scope?: string
          p_tenant: string
        }
        Returns: Json
      }
      list_appointments: {
        Args: {
          p_branch?: string
          p_from: string
          p_lead?: string
          p_patient?: string
          p_to: string
        }
        Returns: {
          branch_id: string
          branch_name: string
          cancel_reason: string
          chair_id: string
          chair_name: string
          doctor_id: string
          doctor_name: string
          ends_at: string
          id: string
          kind: Database["public"]["Enums"]["appointment_kind"]
          lead_id: string
          notes: string
          patient_id: string
          patient_name: string
          patient_phone: string
          starts_at: string
          status: Database["public"]["Enums"]["appointment_status"]
          tenant_id: string
          treatment_id: string
          treatment_name: string
        }[]
      }
      list_events: {
        Args: {
          p_branch: string
          p_from: string
          p_member?: string
          p_to: string
        }
        Returns: {
          all_day: boolean
          branch_id: string
          can_edit: boolean
          can_see: boolean
          ends_at: string
          for_team: boolean
          id: string
          kind: Database["public"]["Enums"]["event_kind"]
          member_id: string
          member_name: string
          notes: string
          repeat: string
          repeat_until: string
          series_id: string
          starts_at: string
          tenant_id: string
          title: string
        }[]
      }
      list_notifications: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_scope?: string
          p_tenant: string
        }
        Returns: Json
      }
      list_platform_notifications: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_scope?: string
          p_visitors?: boolean
        }
        Returns: Json
      }
      list_quote_followups: { Args: { p_quote: string }; Returns: Json }
      list_support_tickets: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_status?: string
          p_tenant: string
        }
        Returns: Json
      }
      list_tasks: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_patient?: string
          p_quote?: string
          p_scope?: string
          p_status?: Database["public"]["Enums"]["task_status"]
          p_tenant: string
          p_until?: string
        }
        Returns: Json
      }
      list_team_emails: {
        Args: { p_tenant: string }
        Returns: {
          email: string
          membership_id: string
        }[]
      }
      mark_quote_followup: {
        Args: { p_note: string; p_quote: string }
        Returns: {
          attended_by: string | null
          created_at: string
          created_by: string | null
          doctor_id: string | null
          down_payment: number
          folio: number
          id: string
          installments: number
          last_followup_at: string | null
          lost_reason: string | null
          notes: string | null
          patient_id: string
          sent_at: string | null
          status: Database["public"]["Enums"]["quote_status"]
          status_changed_at: string
          tenant_id: string
          title: string
          total: number
          updated_at: string
          valid_until: string
        }
        SetofOptions: {
          from: "*"
          to: "quotes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      mark_tasks_seen: { Args: { p_tenant: string }; Returns: number }
      odontogram: {
        Args: { p_at?: string; p_patient: string; p_tz?: string }
        Returns: Json
      }
      open_notifications: {
        Args: { p_id?: string; p_task?: string; p_tenant: string }
        Returns: number
      }
      open_patient: { Args: { p_patient: string }; Returns: Json }
      open_platform_notifications: { Args: { p_id?: string }; Returns: number }
      owner_dashboard: {
        Args: { p_period?: string; p_tenant: string }
        Returns: Json
      }
      patient_account: { Args: { p_patient: string }; Returns: Json }
      patient_activity: {
        Args: { p_limit?: number; p_patient: string }
        Returns: Json
      }
      patient_alerts: { Args: { p_patient: string }; Returns: Json }
      pay_commissions: {
        Args: {
          p_doctor: string
          p_from: string
          p_notes?: string
          p_to: string
        }
        Returns: {
          commissions: number
          doctor_id: string
          id: string
          notes: string | null
          paid_at: string
          paid_by: string | null
          period_from: string
          period_to: string
          rent: number
          tenant_id: string
          total: number
        }
        SetofOptions: {
          from: "*"
          to: "commission_payouts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      payment_stats: {
        Args: { p_day_start: string; p_month_start: string; p_tenant: string }
        Returns: Json
      }
      plan_usage: { Args: { p_tenant: string }; Returns: Json }
      platform_announcements: {
        Args: { p_limit?: number; p_offset?: number; p_scope?: string }
        Returns: Json
      }
      platform_archive_announcement: {
        Args: { p_id: string }
        Returns: undefined
      }
      platform_create_announcement: {
        Args: {
          p_audience: string
          p_body: string
          p_ends_on?: string
          p_link?: string
          p_tenant: string
          p_title: string
        }
        Returns: Json
      }
      platform_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      platform_reply_ticket: {
        Args: { p_body: string; p_status?: string; p_ticket: string }
        Returns: Json
      }
      platform_reply_visitor: {
        Args: { p_body: string; p_chat: string }
        Returns: Json
      }
      platform_set_ticket_status: {
        Args: { p_status: string; p_ticket: string }
        Returns: Json
      }
      platform_set_trial: {
        Args: { p_ends_at: string; p_reason: string; p_tenant: string }
        Returns: {
          brand_color: string
          city: string
          commission_period: string
          created_at: string
          created_by: string | null
          display_name: string
          extra_branches: number
          extra_doctors: number
          id: string
          kind: Database["public"]["Enums"]["tenant_kind"]
          logo_path: string | null
          notes_read_admin: boolean
          notes_read_reception: boolean
          onboarding_state: NonNullable<Json>
          owner_display_name: string
          owner_title: string
          patient_notice_version: string
          payment_seq: number
          quote_seq: number
          record_seq: number
          slug: string
          status: Database["public"]["Enums"]["tenant_status"]
          trial_ends_at: string | null
          updated_at: string
          whatsapp_e164: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tenants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      platform_set_visitor_status: {
        Args: { p_chat: string; p_status: string }
        Returns: Json
      }
      platform_tenants: {
        Args: {
          p_filter?: string
          p_limit?: number
          p_offset?: number
          p_search?: string
        }
        Returns: Json
      }
      platform_tickets: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_search?: string
          p_status?: string
        }
        Returns: Json
      }
      platform_update_announcement: {
        Args: {
          p_body: string
          p_ends_on?: string
          p_id: string
          p_link?: string
          p_title: string
        }
        Returns: undefined
      }
      platform_update_plan: {
        Args: {
          p_extra_branches: number
          p_extra_doctors: number
          p_kind: Database["public"]["Enums"]["tenant_kind"]
          p_reason: string
          p_tenant: string
        }
        Returns: {
          brand_color: string
          city: string
          commission_period: string
          created_at: string
          created_by: string | null
          display_name: string
          extra_branches: number
          extra_doctors: number
          id: string
          kind: Database["public"]["Enums"]["tenant_kind"]
          logo_path: string | null
          notes_read_admin: boolean
          notes_read_reception: boolean
          onboarding_state: NonNullable<Json>
          owner_display_name: string
          owner_title: string
          patient_notice_version: string
          payment_seq: number
          quote_seq: number
          record_seq: number
          slug: string
          status: Database["public"]["Enums"]["tenant_status"]
          trial_ends_at: string | null
          updated_at: string
          whatsapp_e164: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tenants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      platform_visitor_chat: { Args: { p_chat: string }; Returns: Json }
      platform_visitor_chats: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_search?: string
          p_status?: string
        }
        Returns: Json
      }
      public_profile_read: { Args: { p_slug: string }; Returns: Json }
      public_profile_stats: {
        Args: { p_days: number; p_tenant: string }
        Returns: Json
      }
      public_profile_submit: {
        Args: {
          p_email: string
          p_ip_hash?: string
          p_name: string
          p_notice_version: string
          p_phone: string
          p_slug: string
          p_treatment: string
          p_when: string
        }
        Returns: Json
      }
      public_profile_track: {
        Args: {
          p_kind: string
          p_network: string
          p_slug: string
          p_source: string
          p_visitor: string
        }
        Returns: undefined
      }
      push_public_key: { Args: Record<PropertyKey, never>; Returns: string }
      quote_stats: {
        Args: { p_doctor?: string; p_since: string; p_tenant: string }
        Returns: Json
      }
      read_announcement: {
        Args: { p_id: string; p_tenant: string }
        Returns: undefined
      }
      receivables: {
        Args: { p_tenant: string }
        Returns: {
          balance: number
          full_name: string
          last_payment_at: string
          patient_id: string
          phone_e164: string
          quotes: number
        }[]
      }
      record_odontogram_entries: {
        Args: { p_entries: Json; p_patient: string }
        Returns: number
      }
      record_perio_entries: {
        Args: { p_entries: Json; p_patient: string }
        Returns: number
      }
      register_document: {
        Args: {
          p_kind: Database["public"]["Enums"]["document_kind"]
          p_name: string
          p_patient: string
          p_storage_path: string
        }
        Returns: {
          archived_at: string | null
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["document_kind"]
          mime: string
          name: string
          patient_id: string
          retain_until: string
          size_bytes: number
          storage_path: string
          tenant_id: string
          uploaded_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "patient_documents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      register_payment: {
        Args: {
          p_amount: number
          p_method: Database["public"]["Enums"]["payment_method"]
          p_notes?: string
          p_paid_at?: string
          p_patient: string
          p_quote?: string
          p_reference?: string
        }
        Returns: {
          amount: number
          created_at: string
          doctor_id: string | null
          folio: number
          id: string
          method: Database["public"]["Enums"]["payment_method"]
          notes: string | null
          paid_at: string
          patient_id: string
          quote_id: string | null
          reference: string | null
          registered_by: string | null
          tenant_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      remove_push_subscription: {
        Args: { p_endpoint: string }
        Returns: undefined
      }
      reopen_odontogram_entry: {
        Args: { p_entry: string; p_reason: string }
        Returns: string
      }
      reply_support_ticket: {
        Args: { p_body: string; p_ticket: string }
        Returns: Json
      }
      revoke_invitation: {
        Args: { p_invitation: string }
        Returns: {
          accepted_at: string | null
          accepted_by: string | null
          branch_ids: string[]
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          membership_id: string | null
          role: Database["public"]["Enums"]["tenant_role"]
          status: Database["public"]["Enums"]["invitation_status"]
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "invitations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      revoke_member: {
        Args: { p_membership: string }
        Returns: {
          attends: boolean
          created_at: string
          display_name: string
          id: string
          role: Database["public"]["Enums"]["tenant_role"]
          status: Database["public"]["Enums"]["membership_status"]
          tenant_id: string
          updated_at: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "memberships"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_clinical_exam: {
        Args: { p_content: Json; p_patient: string }
        Returns: Json
      }
      save_clinical_history: {
        Args: { p_content: Json; p_patient: string; p_validate?: boolean }
        Returns: Json
      }
      save_evolution_note: {
        Args: {
          p_appointment?: string
          p_content: Json
          p_note?: string
          p_patient: string
          p_treatment?: string
        }
        Returns: Json
      }
      save_public_profile: {
        Args: {
          p_about: string
          p_doctors: string[]
          p_header_branch: string
          p_show_prices: boolean
          p_show_whatsapp: boolean
          p_social: Json
          p_tenant: string
          p_treatments: string[]
        }
        Returns: Json
      }
      save_push_subscription: {
        Args: { p_auth: string; p_endpoint: string; p_p256dh: string }
        Returns: undefined
      }
      save_quote: {
        Args: {
          p_attended_by?: string
          p_doctor: string
          p_down_payment?: number
          p_installments?: number
          p_items: Json
          p_notes?: string
          p_patient: string
          p_quote: string
          p_title?: string
          p_valid_until?: string
        }
        Returns: {
          attended_by: string | null
          created_at: string
          created_by: string | null
          doctor_id: string | null
          down_payment: number
          folio: number
          id: string
          installments: number
          last_followup_at: string | null
          lost_reason: string | null
          notes: string | null
          patient_id: string
          sent_at: string | null
          status: Database["public"]["Enums"]["quote_status"]
          status_changed_at: string
          tenant_id: string
          title: string
          total: number
          updated_at: string
          valid_until: string
        }
        SetofOptions: {
          from: "*"
          to: "quotes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_treatments: {
        Args: { p_items: Json; p_tenant: string }
        Returns: number
      }
      set_announcement_image: {
        Args: { p_alt?: string; p_id: string; p_path?: string }
        Returns: Json
      }
      set_appointment_reminder: {
        Args: { p_appointment: string; p_minutes?: number }
        Returns: undefined
      }
      set_appointment_status: {
        Args: {
          p_appointment: string
          p_reason?: string
          p_status: Database["public"]["Enums"]["appointment_status"]
        }
        Returns: {
          branch_id: string
          cancel_reason: string | null
          chair_id: string
          created_at: string
          created_by: string | null
          doctor_id: string
          ends_at: string
          id: string
          kind: Database["public"]["Enums"]["appointment_kind"]
          lead_id: string | null
          notes: string | null
          patient_id: string | null
          remind_minutes: number | null
          remind_set_at: string
          starts_at: string
          status: Database["public"]["Enums"]["appointment_status"]
          tenant_id: string
          treatment_id: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "appointments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_branch_hours: {
        Args: { p_branch: string; p_hours: Json }
        Returns: {
          address: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          opening_hours: NonNullable<Json>
          tenant_id: string
          timezone: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "branches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_branch_timezone: {
        Args: { p_branch: string; p_timezone: string }
        Returns: {
          address: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          opening_hours: NonNullable<Json>
          tenant_id: string
          timezone: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "branches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_commission_period: {
        Args: { p_period: string; p_tenant: string }
        Returns: {
          brand_color: string
          city: string
          commission_period: string
          created_at: string
          created_by: string | null
          display_name: string
          extra_branches: number
          extra_doctors: number
          id: string
          kind: Database["public"]["Enums"]["tenant_kind"]
          logo_path: string | null
          notes_read_admin: boolean
          notes_read_reception: boolean
          onboarding_state: NonNullable<Json>
          owner_display_name: string
          owner_title: string
          patient_notice_version: string
          payment_seq: number
          quote_seq: number
          record_seq: number
          slug: string
          status: Database["public"]["Enums"]["tenant_status"]
          trial_ends_at: string | null
          updated_at: string
          whatsapp_e164: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tenants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_commission_scheme: {
        Args: {
          p_kind?: Database["public"]["Enums"]["commission_kind"]
          p_membership: string
          p_percent?: number
          p_rent?: number
        }
        Returns: {
          created_by: string | null
          ended_at: string | null
          id: string
          kind: Database["public"]["Enums"]["commission_kind"]
          membership_id: string
          percent: number | null
          rent_amount: number | null
          started_at: string
          tenant_id: string
        }
        SetofOptions: {
          from: "*"
          to: "commission_schemes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_doctor_schedule: {
        Args: { p_hours: Json; p_membership: string }
        Returns: {
          calendar_color: string | null
          created_at: string
          membership_id: string
          phone_e164: string | null
          schedule: Json | null
          specialty: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "doctor_settings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_document_archived: {
        Args: { p_archived: boolean; p_document: string }
        Returns: {
          archived_at: string | null
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["document_kind"]
          mime: string
          name: string
          patient_id: string
          retain_until: string
          size_bytes: number
          storage_path: string
          tenant_id: string
          uploaded_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "patient_documents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_event_reminder: {
        Args: { p_event: string; p_minutes?: number; p_scope?: string }
        Returns: number
      }
      set_lead_status: {
        Args: {
          p_lead: string
          p_reason?: string
          p_status: Database["public"]["Enums"]["lead_status"]
        }
        Returns: {
          assigned_to: string | null
          converted_patient_id: string | null
          created_at: string
          created_by: string | null
          email: string | null
          first_response_at: string | null
          full_name: string
          id: string
          interest: string
          lost_reason: string | null
          notice_version: string
          phone_e164: string | null
          source: Database["public"]["Enums"]["patient_source"]
          status: Database["public"]["Enums"]["lead_status"]
          status_changed_at: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "leads"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_member_attends: {
        Args: { p_attends: boolean; p_membership: string }
        Returns: {
          attends: boolean
          created_at: string
          display_name: string
          id: string
          role: Database["public"]["Enums"]["tenant_role"]
          status: Database["public"]["Enums"]["membership_status"]
          tenant_id: string
          updated_at: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "memberships"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_membership_branches: {
        Args: { p_branch_ids: string[]; p_membership: string }
        Returns: undefined
      }
      set_notes_access: {
        Args: { p_admin: boolean; p_reception: boolean; p_tenant: string }
        Returns: {
          brand_color: string
          city: string
          commission_period: string
          created_at: string
          created_by: string | null
          display_name: string
          extra_branches: number
          extra_doctors: number
          id: string
          kind: Database["public"]["Enums"]["tenant_kind"]
          logo_path: string | null
          notes_read_admin: boolean
          notes_read_reception: boolean
          onboarding_state: NonNullable<Json>
          owner_display_name: string
          owner_title: string
          patient_notice_version: string
          payment_seq: number
          quote_seq: number
          record_seq: number
          slug: string
          status: Database["public"]["Enums"]["tenant_status"]
          trial_ends_at: string | null
          updated_at: string
          whatsapp_e164: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tenants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_onboarding_task: {
        Args: { p_done: boolean; p_task: string; p_tenant: string }
        Returns: Json
      }
      set_patient_archived: {
        Args: { p_archived: boolean; p_patient: string }
        Returns: {
          address: string | null
          archived_at: string | null
          birth_date: string | null
          created_at: string
          created_by: string | null
          curp: string | null
          email: string | null
          emergency_name: string | null
          emergency_phone: string | null
          full_name: string
          guardian_name: string | null
          guardian_phone: string | null
          guardian_relationship: string | null
          id: string
          marital_status: string | null
          occupation: string | null
          phone_e164: string | null
          primary_doctor_id: string | null
          record_number: number
          sex: Database["public"]["Enums"]["patient_sex"] | null
          source: Database["public"]["Enums"]["patient_source"]
          tags: string[]
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "patients"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_patient_identity: {
        Args: {
          p_address?: string
          p_curp?: string
          p_emergency_name?: string
          p_emergency_phone?: string
          p_guardian_name?: string
          p_guardian_phone?: string
          p_guardian_relationship?: string
          p_marital_status?: string
          p_occupation?: string
          p_patient: string
          p_sex?: Database["public"]["Enums"]["patient_sex"]
        }
        Returns: {
          address: string | null
          archived_at: string | null
          birth_date: string | null
          created_at: string
          created_by: string | null
          curp: string | null
          email: string | null
          emergency_name: string | null
          emergency_phone: string | null
          full_name: string
          guardian_name: string | null
          guardian_phone: string | null
          guardian_relationship: string | null
          id: string
          marital_status: string | null
          occupation: string | null
          phone_e164: string | null
          primary_doctor_id: string | null
          record_number: number
          sex: Database["public"]["Enums"]["patient_sex"] | null
          source: Database["public"]["Enums"]["patient_source"]
          tags: string[]
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "patients"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_public_profile_published: {
        Args: { p_published: boolean; p_tenant: string }
        Returns: Json
      }
      set_quote_status: {
        Args: {
          p_quote: string
          p_reason?: string
          p_status: Database["public"]["Enums"]["quote_status"]
        }
        Returns: {
          attended_by: string | null
          created_at: string
          created_by: string | null
          doctor_id: string | null
          down_payment: number
          folio: number
          id: string
          installments: number
          last_followup_at: string | null
          lost_reason: string | null
          notes: string | null
          patient_id: string
          sent_at: string | null
          status: Database["public"]["Enums"]["quote_status"]
          status_changed_at: string
          tenant_id: string
          title: string
          total: number
          updated_at: string
          valid_until: string
        }
        SetofOptions: {
          from: "*"
          to: "quotes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_task_reminder: {
        Args: { p_minutes?: number; p_task: string }
        Returns: {
          appointment_day: string | null
          appointment_id: string | null
          assigned_to: string
          created_at: string
          created_by: string | null
          done_at: string | null
          done_by: string | null
          due_date: string
          due_time: string | null
          id: string
          lead_id: string | null
          note: string | null
          origin: string
          patient_id: string | null
          quote_id: string | null
          remind_minutes: number | null
          schedule_set_at: string
          seen_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          status_note: string | null
          tenant_id: string
          title: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_task_status: {
        Args: {
          p_reason?: string
          p_status: Database["public"]["Enums"]["task_status"]
          p_task: string
        }
        Returns: {
          appointment_day: string | null
          appointment_id: string | null
          assigned_to: string
          created_at: string
          created_by: string | null
          done_at: string | null
          done_by: string | null
          due_date: string
          due_time: string | null
          id: string
          lead_id: string | null
          note: string | null
          origin: string
          patient_id: string | null
          quote_id: string | null
          remind_minutes: number | null
          schedule_set_at: string
          seen_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          status_note: string | null
          tenant_id: string
          title: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_tenant_slug: {
        Args: { p_slug: string; p_tenant: string }
        Returns: string
      }
      set_treatment_commission: {
        Args: {
          p_amount?: number
          p_membership: string
          p_percent?: number
          p_treatment: string
        }
        Returns: {
          amount: number | null
          created_at: string
          created_by: string | null
          id: string
          membership_id: string
          percent: number | null
          tenant_id: string
          treatment_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "commission_treatment_rules"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      sign_clinical_history: {
        Args: {
          p_chart_mark: string
          p_doctor_signature: string
          p_exam_version?: number
          p_history_version: number
          p_patient: string
          p_patient_signature: string
          p_signer: string
          p_signer_name?: string
        }
        Returns: Json
      }
      sign_evolution_note: { Args: { p_note: string }; Returns: Json }
      signature_image: { Args: { p_signature: string }; Returns: Json }
      task_bell: { Args: { p_tenant: string }; Returns: Json }
      update_announcement: {
        Args: {
          p_body: string
          p_ends_on?: string
          p_id: string
          p_link?: string
          p_title: string
        }
        Returns: undefined
      }
      update_appointment: {
        Args: {
          p_appointment: string
          p_branch: string
          p_chair: string
          p_doctor: string
          p_ends_at: string
          p_kind: Database["public"]["Enums"]["appointment_kind"]
          p_notes?: string
          p_starts_at: string
          p_treatment?: string
        }
        Returns: {
          branch_id: string
          cancel_reason: string | null
          chair_id: string
          created_at: string
          created_by: string | null
          doctor_id: string
          ends_at: string
          id: string
          kind: Database["public"]["Enums"]["appointment_kind"]
          lead_id: string | null
          notes: string | null
          patient_id: string | null
          remind_minutes: number | null
          remind_set_at: string
          starts_at: string
          status: Database["public"]["Enums"]["appointment_status"]
          tenant_id: string
          treatment_id: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "appointments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_arco_request: {
        Args: {
          p_request: string
          p_response?: string
          p_status: Database["public"]["Enums"]["arco_status"]
        }
        Returns: {
          channel: string
          created_at: string
          created_by: string | null
          details: string | null
          due_on: string
          id: string
          patient_id: string
          received_on: string
          resolved_at: string | null
          resolved_by: string | null
          response: string | null
          right: Database["public"]["Enums"]["arco_right"]
          status: Database["public"]["Enums"]["arco_status"]
          tenant_id: string
        }
        SetofOptions: {
          from: "*"
          to: "arco_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_branch: {
        Args: {
          p_address?: string
          p_branch: string
          p_is_active?: boolean
          p_name?: string
        }
        Returns: {
          address: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          opening_hours: NonNullable<Json>
          tenant_id: string
          timezone: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "branches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_chair: {
        Args: { p_chair: string; p_is_active?: boolean; p_name?: string }
        Returns: {
          branch_id: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "chairs"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_doctor_profile: {
        Args: {
          p_color?: string
          p_membership: string
          p_name: string
          p_phone?: string
          p_specialty?: string
        }
        Returns: {
          attends: boolean
          created_at: string
          display_name: string
          id: string
          role: Database["public"]["Enums"]["tenant_role"]
          status: Database["public"]["Enums"]["membership_status"]
          tenant_id: string
          updated_at: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "memberships"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_event: {
        Args: {
          p_all_day?: boolean
          p_ends_at: string
          p_event: string
          p_for_team?: boolean
          p_kind?: Database["public"]["Enums"]["event_kind"]
          p_member?: string
          p_notes?: string
          p_scope?: string
          p_starts_at: string
          p_title: string
        }
        Returns: number
      }
      update_lead: {
        Args: {
          p_assigned_to?: string
          p_email?: string
          p_full_name?: string
          p_interest?: string
          p_lead: string
          p_phone_e164?: string
          p_source?: Database["public"]["Enums"]["patient_source"]
        }
        Returns: {
          assigned_to: string | null
          converted_patient_id: string | null
          created_at: string
          created_by: string | null
          email: string | null
          first_response_at: string | null
          full_name: string
          id: string
          interest: string
          lost_reason: string | null
          notice_version: string
          phone_e164: string | null
          source: Database["public"]["Enums"]["patient_source"]
          status: Database["public"]["Enums"]["lead_status"]
          status_changed_at: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "leads"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_member_role: {
        Args: {
          p_membership: string
          p_role: Database["public"]["Enums"]["tenant_role"]
        }
        Returns: {
          attends: boolean
          created_at: string
          display_name: string
          id: string
          role: Database["public"]["Enums"]["tenant_role"]
          status: Database["public"]["Enums"]["membership_status"]
          tenant_id: string
          updated_at: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "memberships"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_my_profile: {
        Args: {
          p_full_name?: string
          p_license?: string
          p_phone_e164?: string
          p_title?: string
        }
        Returns: {
          avatar_path: string | null
          created_at: string
          full_name: string
          id: string
          phone_e164: string | null
          professional_license: string | null
          title: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_patient: {
        Args: {
          p_birth_date?: string
          p_email?: string
          p_full_name?: string
          p_patient: string
          p_phone_e164?: string
          p_primary_doctor?: string
          p_source?: Database["public"]["Enums"]["patient_source"]
          p_tags?: string[]
        }
        Returns: {
          address: string | null
          archived_at: string | null
          birth_date: string | null
          created_at: string
          created_by: string | null
          curp: string | null
          email: string | null
          emergency_name: string | null
          emergency_phone: string | null
          full_name: string
          guardian_name: string | null
          guardian_phone: string | null
          guardian_relationship: string | null
          id: string
          marital_status: string | null
          occupation: string | null
          phone_e164: string | null
          primary_doctor_id: string | null
          record_number: number
          sex: Database["public"]["Enums"]["patient_sex"] | null
          source: Database["public"]["Enums"]["patient_source"]
          tags: string[]
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "patients"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_task: {
        Args: {
          p_assigned_to?: string
          p_due_date?: string
          p_due_time?: string
          p_note?: string
          p_task: string
          p_title?: string
        }
        Returns: {
          appointment_day: string | null
          appointment_id: string | null
          assigned_to: string
          created_at: string
          created_by: string | null
          done_at: string | null
          done_by: string | null
          due_date: string
          due_time: string | null
          id: string
          lead_id: string | null
          note: string | null
          origin: string
          patient_id: string | null
          quote_id: string | null
          remind_minutes: number | null
          schedule_set_at: string
          seen_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          status_note: string | null
          tenant_id: string
          title: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_tenant_identity: {
        Args: {
          p_brand_color?: string
          p_city?: string
          p_display_name?: string
          p_logo_path?: string
          p_owner_display_name?: string
          p_owner_title?: string
          p_tenant: string
          p_whatsapp_e164?: string
        }
        Returns: {
          brand_color: string
          city: string
          commission_period: string
          created_at: string
          created_by: string | null
          display_name: string
          extra_branches: number
          extra_doctors: number
          id: string
          kind: Database["public"]["Enums"]["tenant_kind"]
          logo_path: string | null
          notes_read_admin: boolean
          notes_read_reception: boolean
          onboarding_state: NonNullable<Json>
          owner_display_name: string
          owner_title: string
          patient_notice_version: string
          payment_seq: number
          quote_seq: number
          record_seq: number
          slug: string
          status: Database["public"]["Enums"]["tenant_status"]
          trial_ends_at: string | null
          updated_at: string
          whatsapp_e164: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tenants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      validate_clinical_history: { Args: { p_patient: string }; Returns: Json }
      visitor_chat_read: { Args: { p_token_hash: string }; Returns: Json }
      visitor_chat_send: {
        Args: { p_body: string; p_token_hash: string }
        Returns: Json
      }
      visitor_chat_start: {
        Args: {
          p_body: string
          p_email: string
          p_ip_hash?: string
          p_name: string
          p_phone: string
          p_privacy_version: string
          p_token_hash: string
        }
        Returns: Json
      }
      void_odontogram_entry: {
        Args: { p_entry: string; p_reason: string }
        Returns: undefined
      }
      void_payment: {
        Args: { p_payment: string; p_reason: string }
        Returns: {
          amount: number
          created_at: string
          doctor_id: string | null
          folio: number
          id: string
          method: Database["public"]["Enums"]["payment_method"]
          notes: string | null
          paid_at: string
          patient_id: string
          quote_id: string | null
          reference: string | null
          registered_by: string | null
          tenant_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      appointment_kind: "valoracion" | "tratamiento" | "revision"
      appointment_status:
        | "programada"
        | "confirmada"
        | "llego"
        | "no_asistio"
        | "cancelada"
      arco_right: "acceso" | "rectificacion" | "cancelacion" | "oposicion"
      arco_status: "recibida" | "en_proceso" | "atendida" | "improcedente"
      commission_entry_kind: "comision" | "ajuste"
      commission_kind: "percent_collected" | "chair_rent"
      consent_method: "papel" | "digital"
      consent_source: "signup" | "invite" | "renewal"
      document_kind:
        | "radiografia"
        | "foto"
        | "receta"
        | "consentimiento"
        | "presupuesto"
        | "formulario"
        | "modelo"
        | "otro"
      event_kind: "compromiso" | "junta" | "curso" | "comida" | "personal"
      invitation_status: "pending" | "accepted" | "revoked"
      lead_status:
        | "nuevo"
        | "contactado"
        | "valoracion"
        | "convertido"
        | "perdido"
      membership_status: "active" | "invited" | "revoked"
      patient_sex: "femenino" | "masculino" | "intersexual"
      patient_source:
        | "meta"
        | "perfil"
        | "referido"
        | "whatsapp"
        | "manual"
        | "otro"
      payment_method:
        | "efectivo"
        | "transferencia"
        | "tarjeta_debito"
        | "tarjeta_credito"
        | "otro"
      quote_status:
        | "borrador"
        | "presentado"
        | "en_duda"
        | "aceptado"
        | "en_tratamiento"
        | "terminado"
        | "perdido"
      task_status: "pendiente" | "hecha" | "anulada"
      tenant_kind: "independent" | "clinic"
      tenant_role:
        | "owner"
        | "admin"
        | "reception"
        | "doctor"
        | "doctor_collab"
        | "doctor_intern"
      tenant_status: "active" | "suspended" | "cancelled"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      appointment_kind: ["valoracion", "tratamiento", "revision"],
      appointment_status: [
        "programada",
        "confirmada",
        "llego",
        "no_asistio",
        "cancelada",
      ],
      arco_right: ["acceso", "rectificacion", "cancelacion", "oposicion"],
      arco_status: ["recibida", "en_proceso", "atendida", "improcedente"],
      commission_entry_kind: ["comision", "ajuste"],
      commission_kind: ["percent_collected", "chair_rent"],
      consent_method: ["papel", "digital"],
      consent_source: ["signup", "invite", "renewal"],
      document_kind: [
        "radiografia",
        "foto",
        "receta",
        "consentimiento",
        "presupuesto",
        "formulario",
        "modelo",
        "otro",
      ],
      event_kind: ["compromiso", "junta", "curso", "comida", "personal"],
      invitation_status: ["pending", "accepted", "revoked"],
      lead_status: [
        "nuevo",
        "contactado",
        "valoracion",
        "convertido",
        "perdido",
      ],
      membership_status: ["active", "invited", "revoked"],
      patient_sex: ["femenino", "masculino", "intersexual"],
      patient_source: [
        "meta",
        "perfil",
        "referido",
        "whatsapp",
        "manual",
        "otro",
      ],
      payment_method: [
        "efectivo",
        "transferencia",
        "tarjeta_debito",
        "tarjeta_credito",
        "otro",
      ],
      quote_status: [
        "borrador",
        "presentado",
        "en_duda",
        "aceptado",
        "en_tratamiento",
        "terminado",
        "perdido",
      ],
      task_status: ["pendiente", "hecha", "anulada"],
      tenant_kind: ["independent", "clinic"],
      tenant_role: [
        "owner",
        "admin",
        "reception",
        "doctor",
        "doctor_collab",
        "doctor_intern",
      ],
      tenant_status: ["active", "suspended", "cancelled"],
    },
  },
} as const
