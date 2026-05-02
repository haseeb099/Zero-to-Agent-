import { orchestrateTicket, getDashboardMetrics } from '@/lib/orchestrator/nexus-orchestrator'

export const maxDuration = 60

interface OrchestrateRequest {
  subject: string
  description: string
  customerName?: string
  customerEmail?: string
  priority?: 'low' | 'medium' | 'high' | 'critical'
}

export async function POST(req: Request) {
  const body: OrchestrateRequest = await req.json()
  
  if (!body.subject || !body.description) {
    return Response.json({ error: 'Subject and description are required' }, { status: 400 })
  }

  const encoder = new TextEncoder()
  
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const update of orchestrateTicket(body)) {
          const data = `data: ${JSON.stringify(update)}\n\n`
          controller.enqueue(encoder.encode(data))
        }
        controller.close()
      } catch (error) {
        const errorData = `data: ${JSON.stringify({ 
          type: 'error', 
          data: { 
            message: error instanceof Error ? error.message : 'Unknown error',
            stack: error instanceof Error ? error.stack : undefined
          },
          timestamp: new Date().toISOString()
        })}\n\n`
        controller.enqueue(encoder.encode(errorData))
        controller.close()
      }
    }
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    }
  })
}

export async function GET() {
  try {
    const metrics = await getDashboardMetrics()
    return Response.json(metrics)
  } catch (error) {
    return Response.json({ error: 'Failed to get metrics' }, { status: 500 })
  }
}
