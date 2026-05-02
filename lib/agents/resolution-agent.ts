import { streamText, tool } from 'ai'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import type { Diagnosis, Resolution, ReasoningTrace } from '@/lib/types/database'

const RESOLUTION_SYSTEM_PROMPT = `You are an expert customer support resolution specialist.

Your goal is to craft the perfect response that:
1. Acknowledges the customer's frustration/concern
2. Explains what happened (root cause)
3. Provides clear, actionable steps to resolve
4. Sets appropriate expectations
5. Offers additional help or resources

## Tone Guidelines:
- professional: Clear, formal, business-appropriate
- empathetic: Warm, understanding, acknowledges emotions
- casual: Friendly, conversational, approachable
- formal: Very proper, suitable for enterprise/legal contexts

Match your tone to the situation. High frustration = more empathetic. Technical users = can be more direct.

## Structure:
1. Opening acknowledgment (1-2 sentences)
2. Brief explanation of root cause (2-3 sentences)
3. Resolution steps (numbered list if multiple)
4. Follow-up offer (1 sentence)
5. Closing

Keep responses concise but complete. Aim for 150-250 words.`

export interface ResolutionResult {
  resolution: Resolution
  traces: ReasoningTrace[]
}

export async function runResolutionAgent(
  ticketId: string,
  diagnosis: Diagnosis,
  customerName?: string,
  tone: 'professional' | 'empathetic' | 'casual' | 'formal' = 'empathetic'
): Promise<ResolutionResult> {
  const supabase = await createClient()
  const traces: ReasoningTrace[] = []

  const result = streamText({
    model: 'anthropic/claude-sonnet-4',
    system: RESOLUTION_SYSTEM_PROMPT,
    messages: [{
      role: 'user',
      content: `Generate a ${tone} customer support response for:

Diagnosis:
- Root Cause: ${diagnosis.root_cause}
- Category: ${diagnosis.category}
- Confidence: ${(diagnosis.confidence * 100).toFixed(0)}%
- Affected Systems: ${diagnosis.affected_systems?.join(', ') || 'N/A'}
- Suggested Actions: ${diagnosis.suggested_actions?.join(', ') || 'Standard resolution'}

Customer: ${customerName || 'Valued Customer'}

Craft a response that resolves this issue effectively.`
    }],
    tools: {
      submitResolution: tool({
        description: 'Submit the final resolution response',
        inputSchema: z.object({
          response_text: z.string().describe('The complete customer response'),
          actions_taken: z.array(z.string()).describe('Actions included in the response'),
          follow_up_required: z.boolean().describe('Whether follow-up is needed'),
          satisfaction_predicted: z.number().min(0).max(1).describe('Predicted customer satisfaction (0-1)'),
          reasoning: z.array(z.string()).describe('Reasoning for this resolution approach')
        })
      })
    },
    maxSteps: 3
  })

  let responseText = ''
  for await (const chunk of result.textStream) {
    responseText += chunk
  }

  const finalResult = await result
  const resolutionTool = finalResult.steps.flatMap(s => s.toolCalls).find(tc => tc.toolName === 'submitResolution')

  let resolution: Resolution
  
  if (resolutionTool) {
    const args = resolutionTool.args as {
      response_text: string
      actions_taken: string[]
      follow_up_required: boolean
      satisfaction_predicted: number
      reasoning: string[]
    }

    for (let i = 0; i < args.reasoning.length; i++) {
      const trace: ReasoningTrace = {
        id: crypto.randomUUID(),
        ticket_id: ticketId,
        agent_type: 'resolution',
        step_number: i + 1,
        thought: args.reasoning[i],
        confidence: args.satisfaction_predicted,
        iteration: 1,
        created_at: new Date().toISOString()
      }
      traces.push(trace)

      await supabase.from('reasoning_traces').insert({
        ticket_id: ticketId,
        agent_type: 'resolution',
        step_number: i + 1,
        thought: args.reasoning[i],
        confidence: args.satisfaction_predicted,
        iteration: 1
      })
    }

    const { data: savedResolution } = await supabase.from('resolutions').insert({
      ticket_id: ticketId,
      diagnosis_id: diagnosis.id,
      response_text: args.response_text,
      tone,
      actions_taken: args.actions_taken,
      follow_up_required: args.follow_up_required,
      customer_satisfaction_predicted: args.satisfaction_predicted
    }).select().single()

    resolution = savedResolution as Resolution
  } else {
    const { data: savedResolution } = await supabase.from('resolutions').insert({
      ticket_id: ticketId,
      diagnosis_id: diagnosis.id,
      response_text: responseText,
      tone,
      actions_taken: diagnosis.suggested_actions || [],
      follow_up_required: false,
      customer_satisfaction_predicted: 0.8
    }).select().single()

    resolution = savedResolution as Resolution
  }

  return { resolution, traces }
}

export async function* streamResolutionAgent(
  ticketId: string,
  diagnosis: Diagnosis,
  customerName?: string,
  tone: 'professional' | 'empathetic' | 'casual' | 'formal' = 'empathetic'
): AsyncGenerator<{ type: string; data: unknown }> {
  const supabase = await createClient()

  yield { type: 'status', data: { stage: 'generating', message: 'Crafting resolution...' } }

  const result = streamText({
    model: 'anthropic/claude-sonnet-4',
    system: RESOLUTION_SYSTEM_PROMPT,
    messages: [{
      role: 'user',
      content: `Generate a ${tone} customer support response for:

Diagnosis:
- Root Cause: ${diagnosis.root_cause}
- Category: ${diagnosis.category}
- Confidence: ${(diagnosis.confidence * 100).toFixed(0)}%
- Suggested Actions: ${diagnosis.suggested_actions?.join(', ') || 'Standard resolution'}

Customer: ${customerName || 'Valued Customer'}

Write the response directly - be helpful and clear.`
    }]
  })

  let fullText = ''
  for await (const chunk of result.textStream) {
    fullText += chunk
    yield { type: 'text', data: { chunk, full: fullText } }
  }

  const { data: savedResolution } = await supabase.from('resolutions').insert({
    ticket_id: ticketId,
    diagnosis_id: diagnosis.id,
    response_text: fullText,
    tone,
    actions_taken: diagnosis.suggested_actions || [],
    follow_up_required: false,
    customer_satisfaction_predicted: 0.85
  }).select().single()

  yield { type: 'complete', data: { resolution: savedResolution } }
}
