# n8n-nodes-postnode

This n8n community node sends transactional email with [Postnode](https://postnode.sh): receipts, sign-in codes, order updates and notifications.

- [Installation](#installation)
- [Credentials](#credentials)
- [Send an email](#send-an-email)
- [Example workflow](#example-workflow)
- [Test without emailing customers](#test-without-emailing-customers)
- [Errors](#errors)
- [No duplicate emails](#no-duplicate-emails)
- [Privacy](#privacy)
- [Compatibility](#compatibility)

## Installation

In n8n, open **Settings > Community nodes**, choose **Install** and enter `n8n-nodes-postnode`. The [n8n guide](https://docs.n8n.io/integrations/community-nodes/installation/) has the details and other ways to install it.

**n8n 3 and newer** does not install community nodes from npm unless they are verified by n8n, and this node is not verified yet. On an n8n that you host yourself, set `N8N_UNVERIFIED_PACKAGES_ENABLED=true` in its environment and restart it. This allows every community node from npm, so read about the [risks](https://docs.n8n.io/integrations/community-nodes/risks) first.

## Credentials

1. [Verify a domain](https://postnode.sh/docs/domains) in Postnode. You can only send from verified domains.
2. [Create an API key](https://app.postnode.sh/api-keys) with the access **Send email only**. The node needs no other access. Use a key of its own for n8n, so that you can replace it without touching your other apps.
3. In n8n, create a credential of the type **Postnode API** and paste the key.

n8n checks the key when you save the credential. This sends no email.

## Send an email

Add the **Postnode** node and choose the operation **Send**. It sends one email for each input item.

| Field       | What it does                                                                                    |
| ----------- | ----------------------------------------------------------------------------------------------- |
| **From**    | The sender, such as `Acme <hello@example.com>`, at a verified domain                            |
| **To**      | The recipients, separated by commas. An expression can also give a list                         |
| **Subject** | The subject                                                                                     |
| **Content** | Whether you fill in **HTML**, **Text** or both. Spam filters trust an email more if it has both |

Under **Options**:

| Option              | What it does                                                                                                                                              |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Attachments**     | Files from the input item, up to 20 with 7 MB together. With a **Content ID** such as `logo`, an image can be shown in the HTML as `<img src="cid:logo">` |
| **CC**, **BCC**     | More recipients. To, CC and BCC can have 50 together                                                                                                      |
| **Headers**         | Extra email headers, up to 20                                                                                                                             |
| **Idempotency Key** | See [No duplicate emails](#no-duplicate-emails)                                                                                                           |
| **Reply To**        | Where replies go, up to 10 addresses                                                                                                                      |
| **Send At**         | Sends later, at most 30 days ahead. A time without a time zone is in the time zone of the workflow                                                        |
| **Tags**            | Your own labels, up to 20. Do not put personal data in them                                                                                               |

The result has two ids:

```json
{
	"id": "0197a0c0-0000-7000-8000-000000000001",
	"request_id": "0197a0c0-5b1e-7c3a-9f42-6d1f0a7be210"
}
```

`id` is the email. Search for it in the [Postnode dashboard](https://app.postnode.sh) to see whether the email was delivered. `request_id` is the API request, for the request logs and for support. A result means that Postnode accepted the email, not that it has arrived.

Values from customers can contain characters with a meaning in HTML. The example workflow shows how to escape them.

Postnode is for transactional email. It does not send newsletters or promotions.

## Example workflow

[`workflows/order-confirmation.json`](workflows/order-confirmation.json) sends an order confirmation. The order in it is test data. In n8n, create a workflow, choose **Import from file** in its menu, and follow the note in the workflow.

## Test without emailing customers

- **Send to yourself.** New Postnode accounts can only send to the email addresses of their own members until they are approved, so a test cannot reach a customer.
- **In an approved account,** put your own address in **To** while you test, and use test data as in the example workflow. The node has no test mode: every run that succeeds sends a real email.
- **Look before it goes out.** Set **Send At** to tomorrow. The email then waits in the dashboard, where you can cancel it.

## Errors

The node shows what is wrong, the [error code](https://postnode.sh/docs/errors) and the request id. The most common ones:

| Code                                      | What to do                                                                                        |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `invalid_token`                           | Check the API key in the credential                                                               |
| `domain_not_verified`                     | [Verify the domain](https://postnode.sh/docs/domains) of your From address                        |
| `sandbox_recipient`                       | Send to a member of your organization, or ask for approval under **Get started** in the dashboard |
| `invalid_request`                         | Fix the field that the message names                                                              |
| `quota_exceeded`, `monthly_limit_reached` | You reached a limit. Wait, or raise it                                                            |
| `idempotency_key_reused`                  | Use a key that is different for each email                                                        |

In the settings of the node, **On Error** decides whether the workflow stops, or goes on with the other items. **Retry On Fail** helps if Postnode or your network does not answer for a moment.

## No duplicate emails

If a connection breaks, nobody knows whether the email was accepted. Postnode therefore remembers an idempotency key for 24 hours: the same key returns the first result and sends nothing new.

- **By default,** the node makes a key for each item of an execution. **Retry On Fail** is then safe.
- **If you start a workflow again,** or retry a failed execution from the list of executions, n8n makes a new execution and the email is sent again. To prevent this, set **Idempotency Key** to something that belongs to the event, such as `receipt-{{ $json.orderNumber }}`.
- **As a tool of an AI agent,** every attempt has a new key.

## Privacy

- The node sends the email and the API key to `https://api.postnode.sh` and to no other address.
- Its errors contain neither the API key nor the content or recipients of the email.
- n8n itself stores the input and output of each node with the execution, which includes your email data. You can limit this in the [settings of the workflow](https://docs.n8n.io/workflows/settings/).

## Compatibility

Tested with n8n 2.50 and 3.7.9. The node has no dependencies.

## Development

You need Node.js 24.

```bash
npm ci
npm run dev        # starts n8n with this node
npm test
npm run lint
npm run typecheck
```

[RELEASING.md](RELEASING.md) says how a version is published.

## License

[MIT](LICENSE)
