# Writes sayara-customer-messages.json, the n8n workflow that sends the shop's
# WhatsApp and email messages. Run: python build_workflow.py
import json, uuid

def node(name, type_, version, pos, params, **extra):
    return {'id': str(uuid.uuid5(uuid.NAMESPACE_URL, 'sayara/' + name)), 'name': name, 'type': type_,
            'typeVersion': version, 'position': pos, 'parameters': params, **extra}

supabase_auth = {'authentication': 'predefinedCredentialType', 'nodeCredentialType': 'supabaseApi'}
supabase_cred = {'supabaseApi': {'id': 'sayara-supabase', 'name': 'Sayara Supabase'}}
base = "={{ $('Settings').first().json.supabase_url }}/rest/v1/rpc/"

nodes = [
    node('Every minute', 'n8n-nodes-base.scheduleTrigger', 1.2, [0, 300],
         {'rule': {'interval': [{'field': 'minutes', 'minutesInterval': 1}]}}),
    node('Run now', 'n8n-nodes-base.manualTrigger', 1, [0, 480], {}),
    node('Settings', 'n8n-nodes-base.set', 3.4, [220, 300], {'assignments': {'assignments': [
        {'id': 's1', 'name': 'supabase_url', 'type': 'string', 'value': 'https://kodxvzkmbqrkjhkfwafc.supabase.co'},
        {'id': 's2', 'name': 'waha_url', 'type': 'string', 'value': 'http://localhost:5000'},
        {'id': 's3', 'name': 'waha_session', 'type': 'string', 'value': 'default'},
        {'id': 's4', 'name': 'from_email', 'type': 'string', 'value': 'Sayara Aesthetics <p3lcodes@gmail.com>'},
    ]}, 'options': {}}),
    node('Collect waiting messages', 'n8n-nodes-base.httpRequest', 4.2, [440, 300], {
        'method': 'POST', 'url': base + 'claim_customer_messages', **supabase_auth,
        'sendBody': True, 'specifyBody': 'json', 'jsonBody': '{ "p_limit": 20 }', 'options': {}},
        credentials=supabase_cred, alwaysOutputData=False),
    node('Is there a message', 'n8n-nodes-base.if', 2.2, [660, 300], {
        'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'loose', 'version': 2},
                       'conditions': [{'id': 'c1', 'leftValue': '={{ $json.id }}', 'rightValue': '',
                                       'operator': {'type': 'string', 'operation': 'exists', 'singleValue': True}}],
                       'combinator': 'and'}, 'options': {}}),
    node('WhatsApp or email', 'n8n-nodes-base.if', 2.2, [880, 300], {
        'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
                       'conditions': [{'id': 'c2', 'leftValue': '={{ $json.channel }}', 'rightValue': 'whatsapp',
                                       'operator': {'type': 'string', 'operation': 'equals'}}],
                       'combinator': 'and'}, 'options': {}}),
    node('Send WhatsApp', 'n8n-nodes-base.httpRequest', 4.2, [1120, 200], {
        'method': 'POST', 'url': "={{ $('Settings').first().json.waha_url }}/api/sendText",
        'sendBody': True, 'specifyBody': 'json',
        'jsonBody': "={{ JSON.stringify({ chatId: $json.recipient + '@c.us', text: $json.body, session: $('Settings').first().json.waha_session }) }}",
        'options': {'timeout': 20000}}, onError='continueErrorOutput'),
    node('Send email', 'n8n-nodes-base.emailSend', 2.1, [1120, 420], {
        'fromEmail': "={{ $('Settings').first().json.from_email }}", 'toEmail': '={{ $json.recipient }}',
        'subject': '={{ $json.subject }}', 'emailFormat': 'text', 'text': '={{ $json.body }}',
        'options': {'appendAttribution': False}},
        credentials={'smtp': {'id': 'sayara-smtp', 'name': 'Sayara email (SMTP)'}}, onError='continueErrorOutput'),
    node('Mark sent', 'n8n-nodes-base.httpRequest', 4.2, [1380, 200], {
        'method': 'POST', 'url': base + 'finish_customer_message', **supabase_auth,
        'sendBody': True, 'specifyBody': 'json',
        'jsonBody': "={{ JSON.stringify({ p_id: $('WhatsApp or email').item.json.id, p_sent: true }) }}", 'options': {}},
        credentials=supabase_cred),
    node('Mark not sent', 'n8n-nodes-base.httpRequest', 4.2, [1380, 420], {
        'method': 'POST', 'url': base + 'finish_customer_message', **supabase_auth,
        'sendBody': True, 'specifyBody': 'json',
        'jsonBody': "={{ JSON.stringify({ p_id: $('WhatsApp or email').item.json.id, p_sent: false, p_error: String($json.error?.message || $json.error || $json.message || 'Not sent').slice(0, 400) }) }}",
        'options': {}}, credentials=supabase_cred),
]
connections = {
    'Every minute': {'main': [[{'node': 'Settings', 'type': 'main', 'index': 0}]]},
    'Run now': {'main': [[{'node': 'Settings', 'type': 'main', 'index': 0}]]},
    'Settings': {'main': [[{'node': 'Collect waiting messages', 'type': 'main', 'index': 0}]]},
    'Collect waiting messages': {'main': [[{'node': 'Is there a message', 'type': 'main', 'index': 0}]]},
    'Is there a message': {'main': [[{'node': 'WhatsApp or email', 'type': 'main', 'index': 0}], []]},
    'WhatsApp or email': {'main': [[{'node': 'Send WhatsApp', 'type': 'main', 'index': 0}],
                                   [{'node': 'Send email', 'type': 'main', 'index': 0}]]},
    'Send WhatsApp': {'main': [[{'node': 'Mark sent', 'type': 'main', 'index': 0}],
                               [{'node': 'Mark not sent', 'type': 'main', 'index': 0}]]},
    'Send email': {'main': [[{'node': 'Mark sent', 'type': 'main', 'index': 0}],
                            [{'node': 'Mark not sent', 'type': 'main', 'index': 0}]]},
}
workflow = {'name': 'Sayara – customer messages (WhatsApp and email)', 'nodes': nodes, 'connections': connections,
            'settings': {'executionOrder': 'v1', 'saveDataSuccessExecution': 'none'}, 'active': False,
            'id': 'SayaraMessages01', 'pinData': {}}
open('sayara-customer-messages.json', 'w', encoding='utf8', newline='\n').write(json.dumps(workflow, ensure_ascii=False, indent=2) + '\n')
print('written')
