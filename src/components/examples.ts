export const docs = 'https://github.com/imcollapse/relay/tree/main/docs';
export const github = 'https://github.com/imcollapse/relay';

export const validateExample = [
  'curl "$RELAY_ORIGIN/api/v1/validate" \\',
  '  --header "Authorization: Bearer $RELAY_SERVICE_TOKEN" \\',
  "  --header 'Content-Type: application/json' \\",
  '  --data "{\\"apiKey\\":\\"$CUSTOMER_KEY\\",\\"requiredScopes\\":[\\"widgets:read\\"]}"',
].join('\n');

export const gatewayExample = [
  'curl "$RELAY_ORIGIN/api/v1/gateway/example-project/widgets?locale=en" \\',
  '  --header "Authorization: Bearer $CUSTOMER_KEY"',
].join('\n');

export const typescriptExample = [
  'import { createRelayClient } from "./relay-client";',
  '',
  'const relay = createRelayClient({',
  '  origin: process.env.RELAY_ORIGIN!,',
  '  serviceToken: process.env.RELAY_SERVICE_TOKEN!,',
  '});',
  'const result = await relay.validate({',
  '  apiKey: customerKey,',
  '  requiredScopes: ["widgets:read"],',
  '});',
].join('\n');
