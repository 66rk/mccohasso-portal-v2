# MCCOHASSO Production Portal (React + TypeScript + Supabase)

## Hatua za Kuanzisha
1. `npm install`
2. Weka `.env.local`:
   - `VITE_SUPABASE_URL=...`
   - `VITE_SUPABASE_ANON_KEY=...`
3. Endesha migration ya SQL kwenye Supabase: `supabase/migrations/001_production_schema_rls.sql`
4. Deploy Edge Functions:
   - `supabase functions deploy admin-reset-password`
   - `supabase functions deploy provision-ministry`
5. Jaribu tests: `npm test`
6. Build: `npm run build`
