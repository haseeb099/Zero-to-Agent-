import { createClient } from '@/lib/supabase/server'

const DEMO_TICKETS = [
  // Easy - AI Resolved
  {
    subject: 'How to export data to CSV?',
    description: 'I need to export my project data to a CSV file for a presentation tomorrow. I looked through the settings but cannot find the export option. Where is it located?',
    status: 'resolved',
    priority: 'low',
    category: 'product',
    sentiment_score: 0.2,
    frustration_level: 2,
    customer_name: 'Lisa Thompson',
    customer_email: 'lisa.t@example.com'
  },
  {
    subject: 'Question about Pro plan features',
    description: 'Hi! I am considering upgrading to Pro. Can you tell me what additional features I would get compared to the Basic plan? Specifically interested in team collaboration.',
    status: 'resolved',
    priority: 'low',
    category: 'product',
    sentiment_score: 0.5,
    frustration_level: 1,
    customer_name: 'Alex Rivera',
    customer_email: 'alex.r@example.com'
  },
  {
    subject: 'Request for refund - unused subscription',
    description: 'I signed up for the annual plan but realized I do not need all the features. I have not used the service at all since signing up last week. Please process a full refund.',
    status: 'resolved',
    priority: 'medium',
    category: 'billing',
    sentiment_score: 0.1,
    frustration_level: 3,
    customer_name: 'James Wilson',
    customer_email: 'jwilson@example.com'
  },
  // Medium - AI Resolved with More Analysis
  {
    subject: 'Cannot login after password reset',
    description: 'I reset my password yesterday but now I cannot login at all. I tried the new password multiple times and also tried resetting again but nothing works. This is really frustrating!',
    status: 'resolved',
    priority: 'high',
    category: 'account',
    sentiment_score: -0.5,
    frustration_level: 7,
    customer_name: 'Sarah Johnson',
    customer_email: 'sarah.j@example.com'
  },
  {
    subject: 'Payment declined but card works fine',
    description: 'My credit card payment was declined when trying to upgrade my subscription. I just used this same card at another store with no issues. Can you help me figure out what is wrong?',
    status: 'resolved',
    priority: 'medium',
    category: 'billing',
    sentiment_score: -0.3,
    frustration_level: 5,
    customer_name: 'Michael Chen',
    customer_email: 'mchen@example.com'
  },
  {
    subject: 'App crashes on iPhone',
    description: 'The mobile app keeps crashing whenever I try to open the dashboard. I have iPhone 14 Pro with the latest iOS. I have tried reinstalling but the problem persists.',
    status: 'resolved',
    priority: 'high',
    category: 'technical',
    sentiment_score: -0.4,
    frustration_level: 6,
    customer_name: 'Emily Davis',
    customer_email: 'emily.d@example.com'
  },
  // Escalated - Required Human Intervention
  {
    subject: 'URGENT: Data missing after update!!!',
    description: 'After the latest update ALL my data is gone!!! I had months of work stored there. This is unacceptable! I demand immediate assistance or I will be forced to take legal action!',
    status: 'escalated',
    priority: 'critical',
    category: 'technical',
    sentiment_score: -0.9,
    frustration_level: 10,
    customer_name: 'Robert Anderson',
    customer_email: 'r.anderson@example.com'
  },
  {
    subject: 'Security breach - unauthorized access',
    description: 'Someone accessed my account from an unknown location. I see logins from Russia and China. My business data may be compromised. I need immediate investigation.',
    status: 'escalated',
    priority: 'critical',
    category: 'security',
    sentiment_score: -0.8,
    frustration_level: 9,
    customer_name: 'David Park',
    customer_email: 'd.park@enterprise.com'
  }
]

const DEMO_EPISODIC_MEMORIES = [
  {
    pattern_signature: 'account:password_reset',
    keywords: ['login', 'password', 'reset', 'cannot', 'access'],
    resolution_strategy: 'Clear browser cache; Use incognito mode; Request new password reset link; Check spam folder',
    success_rate: 0.92,
    avg_resolution_time_ms: 45000,
    times_used: 127
  },
  {
    pattern_signature: 'billing:payment_declined',
    keywords: ['payment', 'declined', 'card', 'credit', 'subscription'],
    resolution_strategy: 'Verify card details; Disable popup blocker for 3D Secure; Try alternative payment method',
    success_rate: 0.88,
    avg_resolution_time_ms: 30000,
    times_used: 89
  },
  {
    pattern_signature: 'technical:app_crash',
    keywords: ['crash', 'app', 'mobile', 'iphone', 'android'],
    resolution_strategy: 'Update to latest version; Clear app cache; Reinstall app; Check device compatibility',
    success_rate: 0.85,
    avg_resolution_time_ms: 60000,
    times_used: 156
  },
  {
    pattern_signature: 'billing:refund_request',
    keywords: ['refund', 'cancel', 'subscription', 'money', 'back'],
    resolution_strategy: 'Verify refund eligibility; Process prorated refund; Cancel subscription; Send confirmation',
    success_rate: 0.95,
    avg_resolution_time_ms: 25000,
    times_used: 203
  },
  {
    pattern_signature: 'product:export_data',
    keywords: ['export', 'csv', 'download', 'data', 'file'],
    resolution_strategy: 'Navigate to Settings > Data > Export; Select format and date range; Download file',
    success_rate: 0.98,
    avg_resolution_time_ms: 15000,
    times_used: 312
  }
]

const DEMO_LEARNING_INSIGHTS = [
  {
    insight_type: 'automation_opportunity',
    title: 'Password Reset Flow Improvement',
    description: 'Analysis shows 73% of password reset issues are caused by cached credentials. Implementing automatic cache clear suggestion could prevent 89 tickets per month.',
    confidence: 0.87,
    potential_impact: 'high',
    times_observed: 127,
    is_actionable: true
  },
  {
    insight_type: 'common_issue',
    title: '3D Secure Payment Failures',
    description: 'Popup blockers are causing 45% of payment failures. Consider implementing inline 3D Secure verification instead of popup-based flow.',
    confidence: 0.91,
    potential_impact: 'high',
    times_observed: 89,
    is_actionable: true
  },
  {
    insight_type: 'escalation_pattern',
    title: 'Data Loss Tickets Require Immediate Escalation',
    description: 'Tickets mentioning "data loss" or "data missing" have 94% escalation rate. Consider auto-escalating these to senior support.',
    confidence: 0.94,
    potential_impact: 'critical',
    times_observed: 34,
    is_actionable: true
  },
  {
    insight_type: 'sentiment_trend',
    title: 'Mobile App Satisfaction Declining',
    description: 'Customer satisfaction for mobile app issues has dropped 12% over the past month, correlating with v2.3.1 release.',
    confidence: 0.82,
    potential_impact: 'medium',
    times_observed: 156,
    is_actionable: true
  }
]

export async function POST() {
  const supabase = await createClient()

  try {
    // Clear existing demo data
    await supabase.from('analytics_events').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await supabase.from('learning_insights').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await supabase.from('episodic_memories').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await supabase.from('resolutions').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await supabase.from('diagnoses').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await supabase.from('escalations').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await supabase.from('reasoning_traces').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await supabase.from('tickets').delete().neq('id', '00000000-0000-0000-0000-000000000000')

    // Insert demo tickets
    const { data: tickets } = await supabase.from('tickets').insert(DEMO_TICKETS).select()

    // Insert episodic memories
    await supabase.from('episodic_memories').insert(DEMO_EPISODIC_MEMORIES)

    // Insert learning insights
    await supabase.from('learning_insights').insert(DEMO_LEARNING_INSIGHTS)

    // Insert some analytics events
    const analyticsEvents = tickets?.map(t => ({
      event_type: 'ticket_resolved',
      ticket_id: t.id,
      duration_ms: Math.floor(Math.random() * 60000) + 15000,
      success: true,
      metadata: { auto_resolved: Math.random() > 0.2 }
    })) || []

    await supabase.from('analytics_events').insert(analyticsEvents)

    return Response.json({ 
      success: true, 
      seeded: {
        tickets: tickets?.length || 0,
        memories: DEMO_EPISODIC_MEMORIES.length,
        insights: DEMO_LEARNING_INSIGHTS.length
      }
    })
  } catch (error) {
    console.error('Seed error:', error)
    return Response.json({ error: 'Failed to seed data' }, { status: 500 })
  }
}

export async function DELETE() {
  const supabase = await createClient()

  try {
    await supabase.from('analytics_events').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await supabase.from('learning_insights').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await supabase.from('episodic_memories').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await supabase.from('resolutions').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await supabase.from('diagnoses').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await supabase.from('escalations').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await supabase.from('reasoning_traces').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await supabase.from('tickets').delete().neq('id', '00000000-0000-0000-0000-000000000000')

    return Response.json({ success: true, message: 'All data cleared' })
  } catch (error) {
    return Response.json({ error: 'Failed to clear data' }, { status: 500 })
  }
}
