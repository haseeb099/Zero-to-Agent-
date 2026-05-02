import { createClient } from '@/lib/supabase/server'

export async function GET() {
  const supabase = await createClient()

  const [insights, memories, recentTickets] = await Promise.all([
    supabase.from('learning_insights').select('*').order('times_observed', { ascending: false }).limit(10),
    supabase.from('episodic_memories').select('*').order('times_used', { ascending: false }).limit(10),
    supabase.from('tickets').select('id, subject, status, category, created_at').order('created_at', { ascending: false }).limit(10)
  ])

  return Response.json({
    insights: insights.data || [],
    patterns: memories.data || [],
    recent_tickets: recentTickets.data || []
  })
}
