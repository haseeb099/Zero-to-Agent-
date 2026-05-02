import { generateText, Output } from 'ai'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import type { Escalation, ReasoningTrace } from '@/lib/types/database'

const ESCALATION_SYSTEM_PROMPT = `You are an escalation prediction specialist for an AI-powered support system.

Your job is to analyze support tickets and predict if they require human intervention.

## When to ESCALATE (probability 0.8+):
- Legal threats or mentions of lawyers/lawsuits
- Data loss or security breach reports
- Threats to public reputation (social media, reviews)
- Physical safety concerns
- VIP/enterprise customers with SLA requirements
- Repeated failed resolution attempts (3+ contacts)
- Explicit requests to speak with a human/manager

## When AI CAN HANDLE (probability 0.0-0.5):
- Password resets, login issues
- How-to questions and feature explanations
- Simple billing inquiries
- Standard refund requests (within policy)
- Bug reports with clear steps
- Feature requests
- Account settings changes
- Basic troubleshooting

## Medium Risk (probability 0.5-0.8):
- Frustrated but reasonable customers
- Complex multi-system issues
- Large refunds (> $500)
- Account access disputes
- Urgent deadlines mentioned

## Important Guidelines:
- Most routine support tickets (70%+) can be handled by AI
- Frustration alone does NOT require escalation unless extreme
- Focus on issue COMPLEXITY, not just customer emotion
- Default to AI resolution unless clear escalation triggers exist`

const escalationSchema = z.object({
  probability: z.number().min(0).max(1).describe('Escalation probability (0-1)'),
  risk_factors: z.array(z.string()).describe('Identified risk factors'),
  recommended_action: z.string().describe('Recommended preemptive action'),
  urgency: z.enum(['low', 'medium', 'high', 'critical']).describe('Urgency level'),
  reasoning: z.array(z.string()).describe('Step-by-step reasoning')
})

export interface EscalationResult {
  escalation: Escalation
  traces: ReasoningTrace[]
}

export async function runEscalationPredictor(
  ticketId: string,
  subject: string,
  description: string,
  sentimentScore?: number,
  previousEscalations?: number
): Promise<EscalationResult> {
  const supabase = await createClient()
  const traces: ReasoningTrace[] = []

  try {
    const { output: prediction } = await generateText({
      model: 'openai/gpt-4o',
      system: ESCALATION_SYSTEM_PROMPT,
      output: Output.object({
        schema: escalationSchema
      }),
      messages: [{
        role: 'user',
        content: `Analyze this ticket for escalation risk:

Subject: ${subject}
Description: ${description}

${sentimentScore !== undefined ? `Sentiment Score: ${sentimentScore}` : ''}
${previousEscalations !== undefined ? `Previous Escalations: ${previousEscalations}` : ''}

Predict the likelihood of needing human intervention.`
      }]
    })
    
    if (!prediction) {
      throw new Error('No prediction generated')
    }

    // Save reasoning traces
    for (let i = 0; i < prediction.reasoning.length; i++) {
      const trace: ReasoningTrace = {
        id: crypto.randomUUID(),
        ticket_id: ticketId,
        agent_type: 'escalation',
        step_number: i + 1,
        thought: prediction.reasoning[i],
        confidence: prediction.probability,
        iteration: 1,
        created_at: new Date().toISOString()
      }
      traces.push(trace)

      await supabase.from('reasoning_traces').insert({
        ticket_id: ticketId,
        agent_type: 'escalation',
        step_number: i + 1,
        thought: prediction.reasoning[i],
        confidence: prediction.probability,
        iteration: 1
      })
    }

    // Save escalation record
    const { data: savedEscalation } = await supabase.from('escalations').insert({
      ticket_id: ticketId,
      escalation_probability: prediction.probability,
      risk_factors: prediction.risk_factors,
      recommended_action: prediction.recommended_action,
      was_escalated: prediction.probability >= 0.8
    }).select().single()

    if (prediction.probability >= 0.8) {
      await supabase.from('tickets').update({
        status: 'escalated',
        priority: 'critical'
      }).eq('id', ticketId)
    }

    return {
      escalation: savedEscalation as Escalation,
      traces
    }
  } catch (error) {
    
    // Fallback - create a default low-risk escalation
    const { data: savedEscalation } = await supabase.from('escalations').insert({
      ticket_id: ticketId,
      escalation_probability: 0.2,
      risk_factors: ['Unable to fully analyze - defaulting to low risk'],
      recommended_action: 'Proceed with AI resolution, monitor outcome'
    }).select().single()

    return {
      escalation: savedEscalation as Escalation,
      traces: []
    }
  }
}

export async function analyzeSentiment(text: string): Promise<{ score: number; frustration: number }> {
  try {
    const { output } = await generateText({
      model: 'openai/gpt-4o-mini',
      output: Output.object({
        schema: z.object({
          score: z.number().min(-1).max(1).describe('Sentiment score from -1 (negative) to 1 (positive)'),
          frustration: z.number().min(1).max(10).describe('Frustration level from 1 (calm) to 10 (very frustrated)')
        })
      }),
      messages: [{
        role: 'user',
        content: `Analyze the sentiment of this customer support text:

"${text}"

Determine the overall sentiment and frustration level.`
      }]
    })

    if (output) {
      return output
    }
  } catch {
    // Fallback to neutral sentiment
  }
  
  return { score: 0, frustration: 5 }
}
