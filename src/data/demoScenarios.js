/**
 * Four scripted demo scenarios routed through the real Phase 3/4/6 pipeline.
 */
export const DEMO_SCENARIOS = [
  {
    id: 'clean_hinglish_saree',
    title: '1. Clean Hinglish Saree',
    subtitle: 'Full flow + voice edit & share',
    language: 'hi-IN',
    steps: [
      {
        id: 'capture',
        label: 'Initial Hinglish capture',
        type: 'capture',
        transcript:
          'Yeh pure Chanderi silk saree hai, haath se zari border buna hai, 6.5 meter, dry clean only, 4200 rupaye mein do piece ready hain, do din mein dispatch',
      },
      {
        id: 'edit',
        label: 'Voice edit command',
        type: 'reply',
        transcript: 'Price 4500 karo',
      },
      {
        id: 'confirm',
        label: 'Confirm command',
        type: 'reply',
        transcript: 'Haan, bhej do',
      },
    ],
  },
  {
    id: 'noisy_workshop_retry',
    title: '2. Noisy Workshop Retry',
    subtitle: 'Noise badge → clear retry',
    language: 'hi-IN',
    steps: [
      {
        id: 'noise',
        label: 'Simulated background noise',
        type: 'noise',
        transcript: '',
      },
      {
        id: 'retry',
        label: 'Clear retry capture',
        type: 'capture',
        transcript:
          'Terracotta kulhad set, hand thrown, 250 ml, saade chaar hazaar mein teen set ready, kal dispatch',
      },
    ],
  },
  {
    id: 'missing_dispatch_tamil',
    title: '3. Missing Dispatch (Tamil)',
    subtitle: 'Tamil follow-up slot fill',
    language: 'ta-IN',
    steps: [
      {
        id: 'capture',
        label: 'Initial Tamil capture',
        type: 'capture',
        transcript:
          'Idhu pure Kanchipuram cotton saree, handloom, 6 meter, hand wash, 2800 rupees, 4 piece ready',
      },
      {
        id: 'followup',
        label: 'Tamil dispatch follow-up',
        type: 'reply',
        transcript: 'Moonu naal',
      },
    ],
  },
  {
    id: 'low_confidence_price',
    title: '4. Low-Confidence Price',
    subtitle: 'Amber disambiguation',
    language: 'hi-IN',
    steps: [
      {
        id: 'capture',
        label: 'Ambiguous price capture',
        type: 'capture',
        transcript:
          'Block printed cotton dupatta, 2.5 meter, hand wash only, 4200 ya 4500 rupaye mein 5 piece, do din dispatch',
      },
      {
        id: 'disambiguate',
        label: 'Disambiguation reply',
        type: 'reply',
        transcript: '4500',
      },
    ],
  },
]

export function getDemoScenario(scenarioId) {
  return DEMO_SCENARIOS.find((s) => s.id === scenarioId) || null
}
