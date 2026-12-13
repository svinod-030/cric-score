# Google Play developer support

The Android Settings screen offers three one-time, consumable support purchases. Create these in Google Play Console under **Monetize > Products > In-app products**:

| Product ID | Display name | Suggested India price |
| --- | --- | --- |
| `support_coffee` | Buy me a coffee | ₹99 |
| `support_breakfast` | Buy me breakfast | ₹299 |
| `support_lunch` | Buy me lunch | ₹499 |

Set the product prices and activate all three products in Play Console. The app reads each product's localized price from Google Play; the suggested INR amounts are configured in Play Console, not hardcoded in the app.

After each newly completed match, Android users see a support prompt. **Support now** opens the Settings support options, **Not now** dismisses the prompt for that match, and **Never** saves a preference to stop future prompts.

Unfinished support purchases are recovered and completed when the app connects to Google Play and when it returns to the foreground.

After adding the products, build and distribute the app through a Play testing track. In-app purchases require a native Android build and cannot be tested in Expo Go. Ensure the tester account is licensed for the app and that the products are active before testing.
