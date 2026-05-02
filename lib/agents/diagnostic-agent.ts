import { generateText, Output } from 'ai'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import type { Diagnosis, ReasoningTrace, AgentType } from '@/lib/types/database'

const DIAGNOSTIC_SYSTEM_PROMPT = `You are a senior support diagnostician with expertise in root cause analysis.

Your task is to analyze customer support tickets and provide precise diagnoses.

## Analysis Framework:
1. **Symptom Extraction**: Identify explicit and implicit symptoms
2. **Context Analysis**: Consider customer history, sentiment, and urgency
3. **Pattern Matching**: Compare with known issue patterns
4. **Root Cause Identification**: Determine the underlying cause, not just symptoms
5. **Confidence Assessment**: Rate your confidence based on available evidence

## Output Requirements:
- Be specific and actionable
- Identify affected systems/components
- Suggest concrete next steps
- Rate confidence honestly (0.0-1.0)

## Categories:
- billing: Payment, subscription, pricing issues
- technical: Bugs, errors, feature malfunctions
- account: Login, access, permissions, settings
- shipping: Delivery, tracking, returns
- product: Quality, compatibility, usage questions
- general: Other inquiries`

const CRITIC_SYSTEM_PROMPT = `You are a critical analyst reviewing support diagnoses.

Your role is to identify weaknesses, blind spots, and improvement opportunities in diagnoses.

## Critique Framework:
1. **Completeness**: Are all symptoms addressed?
2. **Accuracy**: Does the diagnosis match the evidence?
3. **Specificity**: Is the root cause precise enough to act on?
4. **Alternatives**: Are other explanations considered?
5. **Risk Assessment**: Are edge cases or complications noted?

Be constructive but thorough. Identify specific improvements.`

const diagnosisSchema = z.object({
  root_cause: z.string().describe('The identified root cause of the issue'),
  confidence: z.number().min(0).max(1).describe('Confidence in this diagnosis (0-1)'),
  category: z.string().describe('Primary category: billing, technical, account, shipping, product, general'),
  sub_category: z.string().nullable().describe('More specific sub-category'),
  affected_systems: z.array(z.string()).describe('Systems or components affected'),
  suggested_actions: z.array(z.string()).describe('Recommended actions to resolve'),
  reasoning_steps: z.array(z.string()).describe('Step-by-step reasoning that led to this diagnosis')
})

const critiqueSchema = z.object({
  critique: z.string().describe('Overall critique of the diagnosis'),
  improvements: z.array(z.string()).describe('Specific improvements to make'),
  confidence_adjustment: z.number().min(-0.3).max(0.3).describe('Suggested confidence adjustment')
})

export interface DiagnosticResult {
  diagnosis: Diagnosis
  traces: ReasoningTrace[]
}

export async function runDiagnosticAgent(
  ticketId: string,
  subject: string,
  description: string,
  customerContext?: { name?: string; email?: string; history?: string },
  iterations: number = 3
): Promise<DiagnosticResult> {
  const supabase = await createClient()
  const traces: ReasoningTrace[] = []
  let currentDiagnosis: Partial<Diagnosis> | null = null
  let lastCritique: { critique: string; improvements: string[] } | null = null
  
  for (let iteration = 1; iteration <= iterations; iteration++) {
    const diagnosisPrompt = iteration === 1
      ? `Analyze this support ticket:
Subject: ${subject}
Description: ${description}
${customerContext?.name ? `Customer: ${customerContext.name}` : ''}
${customerContext?.history ? `History: ${customerContext.history}` : ''}`
      : `Improve your previous diagnosis based on this critique:
Previous Diagnosis: ${currentDiagnosis?.root_cause}
Critique: ${lastCritique?.critique}
Improvements needed: ${lastCritique?.improvements?.join(', ')}

Original ticket:
Subject: ${subject}
Description: ${description}`

    try {
      const { output: diagArgs } = await generateText({
        model: 'openai/gpt-4o',
        system: DIAGNOSTIC_SYSTEM_PROMPT,
        output: Output.object({ schema: diagnosisSchema }),
        messages: [{ role: 'user', content: diagnosisPrompt }]
      })
      
      if (!diagArgs) {
        throw new Error('No diagnosis generated')
      }

      // Save reasoning traces
      for (let i = 0; i < diagArgs.reasoning_steps.length; i++) {
        const trace: ReasoningTrace = {
          id: crypto.randomUUID(),
          ticket_id: ticketId,
          agent_type: 'diagnostic' as AgentType,
          step_number: i + 1,
          thought: diagArgs.reasoning_steps[i],
          confidence: diagArgs.confidence,
          iteration,
          created_at: new Date().toISOString()
        }
        traces.push(trace)
        
        await supabase.from('reasoning_traces').insert({
          ticket_id: ticketId,
          agent_type: 'diagnostic',
          step_number: i + 1,
          thought: diagArgs.reasoning_steps[i],
          confidence: diagArgs.confidence,
          iteration
        })
      }

      currentDiagnosis = {
        id: crypto.randomUUID(),
        ticket_id: ticketId,
        root_cause: diagArgs.root_cause,
        confidence: diagArgs.confidence,
        category: diagArgs.category,
        sub_category: diagArgs.sub_category ?? undefined,
        affected_systems: diagArgs.affected_systems,
        suggested_actions: diagArgs.suggested_actions,
        iteration,
        is_final: iteration === iterations,
        created_at: new Date().toISOString()
      }

      // Run critic if not final iteration
      if (iteration < iterations) {
        try {
          const { output: critiqueArgs } = await generateText({
            model: 'openai/gpt-4o',
            system: CRITIC_SYSTEM_PROMPT,
            output: Output.object({ schema: critiqueSchema }),
            messages: [{
              role: 'user',
              content: `Review this diagnosis:
Root Cause: ${currentDiagnosis.root_cause}
Confidence: ${currentDiagnosis.confidence}
Category: ${currentDiagnosis.category}
Affected Systems: ${currentDiagnosis.affected_systems?.join(', ')}
Suggested Actions: ${currentDiagnosis.suggested_actions?.join(', ')}

Original ticket:
Subject: ${subject}
Description: ${description}`
            }]
          })
          
          if (critiqueArgs) {
            lastCritique = {
              critique: critiqueArgs.critique,
              improvements: critiqueArgs.improvements
            }
            
            currentDiagnosis.critique = critiqueArgs.critique
            currentDiagnosis.critique_improvements = critiqueArgs.improvements
            
            const criticTrace: ReasoningTrace = {
              id: crypto.randomUUID(),
              ticket_id: ticketId,
              agent_type: 'critic' as AgentType,
              step_number: 1,
              thought: `Critique: ${critiqueArgs.critique}\nImprovements: ${critiqueArgs.improvements.join('; ')}`,
              confidence: critiqueArgs.confidence_adjustment,
              iteration,
              created_at: new Date().toISOString()
            }
            traces.push(criticTrace)
            
            await supabase.from('reasoning_traces').insert({
              ticket_id: ticketId,
              agent_type: 'critic',
              step_number: 1,
              thought: criticTrace.thought,
              confidence: critiqueArgs.confidence_adjustment,
              iteration
            })
          }
        } catch (critiqueError) {
          console.error('[v0] Critique error:', critiqueError)
          // Continue without critique
        }
      }
    } catch (diagError) {
      console.error('[v0] Diagnosis error in iteration', iteration, ':', diagError)
      
      // If first iteration fails, create a fallback diagnosis
      if (iteration === 1) {
        currentDiagnosis = {
          id: crypto.randomUUID(),
          ticket_id: ticketId,
          root_cause: 'Unable to fully analyze - requires manual review',
          confidence: 0.3,
          category: 'general',
          affected_systems: ['unknown'],
          suggested_actions: ['Review ticket manually', 'Contact customer for clarification'],
          iteration: 1,
          is_final: true,
          created_at: new Date().toISOString()
        }
        break
      }
    }
  }

  // Save final diagnosis to database
  const { data: savedDiagnosis } = await supabase.from('diagnoses').insert({
    ticket_id: ticketId,
    root_cause: currentDiagnosis!.root_cause,
    confidence: currentDiagnosis!.confidence,
    category: currentDiagnosis!.category,
    sub_category: currentDiagnosis!.sub_category,
    affected_systems: currentDiagnosis!.affected_systems,
    suggested_actions: currentDiagnosis!.suggested_actions,
    iteration: currentDiagnosis!.iteration,
    is_final: true,
    critique: currentDiagnosis!.critique,
    critique_improvements: currentDiagnosis!.critique_improvements
  }).select().single()

  return {
    diagnosis: savedDiagnosis as Diagnosis,
    traces
  }
}
