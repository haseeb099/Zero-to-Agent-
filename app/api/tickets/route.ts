import { createClient } from '@/lib/supabase/server'
import { getTicketHistory } from '@/lib/orchestrator/nexus-orchestrator'

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  const status = searchParams.get('status')
  const limit = parseInt(searchParams.get('limit') || '50')
  
  const supabase = await createClient()

  if (id) {
    const history = await getTicketHistory(id)
    return Response.json(history)
  }

  let query = supabase
    .from('tickets')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit)

  if (status) {
    query = query.eq('status', status)
  }

  const { data, error } = await query

  if (error) {
    return Response.json({ error: error.message }, { status: 500 })
  }

  return Response.json(data)
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  
  if (!id) {
    return Response.json({ error: 'Ticket ID required' }, { status: 400 })
  }

  const supabase = await createClient()
  const { error } = await supabase.from('tickets').delete().eq('id', id)

  if (error) {
    return Response.json({ error: error.message }, { status: 500 })
  }

  return Response.json({ success: true })
}
