# Silent Signal

Silent Signal is a full-stack behavioral biometric fraud detection prototype for a fintech checkout flow. It demonstrates how interaction behavior can help detect account takeover before payment authorization, even when an attacker has valid credentials.

## Run

```bash
npm start
```

Open `http://localhost:3000`.

## Demo Flow

1. Enroll the demo user with three natural checkout samples.
2. Run a normal verification attempt and show the low-risk approval.
3. Run **Simulate attacker** and show the same checkout getting blocked because the behavior no longer matches the enrolled user.
4. Open **Analyst dashboard** to review the audit trail and explainability breakdown.

## What Is Captured

- Keystroke intervals per field
- Field completion times
- Backspace and correction count
- Mouse speed, direction changes, hover delay, and path linearity
- Total session duration

## Scoring

The prototype uses deterministic statistical heuristics for live-demo reliability. It compares the current interaction vector against the user's baseline and generates a risk score, threshold decision, and plain-language reasoning.

In production, the same event stream would feed a trained sequence model, such as an LSTM or graph-based model over keystroke and pointer sequences, with privacy controls, drift monitoring, and risk-policy calibration.

## My Build Process / Challenges

I started by framing the product around a simple hackathon story: traditional fraud systems usually react after transaction details look suspicious, but Silent Signal watches how the checkout is being filled before the payment is completed. That made the main goal clear: the demo needed to show a normal user getting approved and an attacker-like session getting blocked in a way judges could understand instantly.

The build was split into small product flows. First, I created the enrollment path so the app could collect multiple checkout samples and establish a baseline. Then I added the verification path, where a fresh interaction session is compared against that baseline using timing, correction, and mouse movement signals. After that, I added the analyst dashboard so every decision had an audit trail instead of feeling like a black box.

The biggest challenge was making the system feel real-time while still staying reliable for a five-minute live pitch. A fully trained behavioral biometric model would need a larger dataset, so I used deterministic statistical heuristics that update during interaction and produce consistent results on stage. This kept the demo honest while still showing the core idea clearly.

I also prioritized the attack simulation because it creates the strongest before-and-after moment: the same checkout can look safe when the enrolled user behaves normally, then become high risk when the interaction pattern becomes fast, uniform, and unfamiliar. The final polish focused on making that contrast easy to present without extra explanation.
