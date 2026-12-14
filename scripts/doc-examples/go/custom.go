package main

// customCalls writes the calls whose input or output is a file or a stream.
// Everything else comes from the method signatures of the SDK.
var customCalls = map[string]func(*program, *inputs) error{
	"MessagingClient.WhatsAppMedia.CreateUploadGrant": uploadGrant,
	"MessagingClient.WhatsAppMedia.RelayUpload":       relayUpload,
	"MessagingClient.OfficialGroups.SetPicture":       groupPicture,
	"ProjectClient.Events.Stream":                     eventStream,
}

// implied lists request fields that a method always sends itself.
var implied = map[string][]string{"MessagingClient.Connections.QR": {"format"}}

// projectPaths lists team methods whose project counterpart uses another path.
var projectPaths = map[string]bool{"TeamClient.Operations.ListTransitions": true}

// uploadGrant takes the media type and the hash as plain arguments, under names
// that differ from the request.
func uploadGrant(p *program, in *inputs) error {
	connection, _ := in.next("connection")
	body := &object{values: map[string]any{}}
	for _, k := range []string{"type", "fileEncSha256"} {
		v, _ := in.take(k)
		body.set(k, v)
	}
	if o, _ := in.body.(*object); o != nil && len(o.keys) > 0 {
		return cannot("the SDK method has no argument for %s", o.keys[0])
	}
	sig, _ := p.s.method(p.s.lookup("WhatsAppMediaResource"), "CreateUploadGrant")
	kind, err := p.s.value(sig.Params().At(2).Type(), body.values["type"], "type")
	if err != nil {
		return err
	}
	hash, err := p.s.value(sig.Params().At(3).Type(), body.values["fileEncSha256"], "encryptedHash")
	if err != nil {
		return err
	}
	args := []*node{leaf("ctx"), leaf("%s", quote(queryText(connection))), kind, hash}
	return p.invoke("client.WhatsAppMedia().CreateUploadGrant", args, sig.Results())
}

// relayUpload sends a file that the reader has already encrypted.
func relayUpload(p *program, in *inputs) error {
	connection, _ := in.next("connection")
	kind, _ := in.take("type")
	hash, _ := in.take("fileEncSha256")
	if len(in.query.keys) > 0 {
		return cannot("this example does not cover the query field %s", in.query.keys[0])
	}
	info := &object{values: map[string]any{}}
	info.set("mediaType", kind)
	info.set("fileEncSha256", hash)
	literal, err := p.s.value(p.s.lookup("EncryptedMediaInfo"), info, "")
	if err != nil {
		return err
	}
	p.hoist([]*node{literal})
	for _, path := range []string{"io", "os"} {
		p.use(path)
	}
	p.line("// photo.enc holds the bytes that EncryptWhatsAppMedia produced.")
	p.line("file, err := os.Stat(\"photo.enc\")\nif err != nil {\nlog.Fatal(err)\n}")
	literal.elements = append(literal.elements, element{"EncryptedLength", leaf("file.Size()")})
	p.line("info := %s", literal.write(1, 60))
	p.line("open := func(context.Context) (io.ReadCloser, error) {\nreturn os.Open(\"photo.enc\")\n}")
	p.line("response, err := client.WhatsAppMedia().RelayUpload(ctx, %s, info, open)", quote(queryText(connection)))
	p.check()
	p.line("\nfmt.Println(\"URL:\", response.URL)\nfmt.Println(\"Direct path:\", response.DirectPath)")
	return nil
}

func groupPicture(p *program, in *inputs) error {
	connection, _ := in.next("connection")
	group, _ := in.next("group")
	p.use("os")
	p.line("picture, err := os.ReadFile(\"group.jpg\")\nif err != nil {\nlog.Fatal(err)\n}")
	p.names["picture"] = true
	sig, _ := p.s.method(p.s.lookup("OfficialGroups"), "SetPicture")
	args := []*node{leaf("ctx"), leaf("%s", quote(queryText(connection))), leaf("%s", quote(queryText(group))), leaf("picture")}
	if options := p.requestOptions(); options != nil {
		args = append(args, options)
	}
	return p.invoke("client.OfficialGroups().SetPicture", args, sig.Results())
}

// eventStream reads a few events and stops. The stream itself never ends.
func eventStream(p *program, in *inputs) error {
	params, err := p.queryStruct(p.s.lookup("EventStreamParams"), in.query)
	if err != nil {
		return err
	}
	p.hoist([]*node{params})
	p.line("stream, err := client.Events().Stream(%s)\nif err != nil {\nlog.Fatal(err)\n}\n", params.write(1, 50))
	p.line("// Stop after three events. Remove the limit to keep listening.\nreceived := 0")
	p.line("for item, err := range stream.Items(ctx) {")
	p.check()
	p.line(`fmt.Printf("Event ID: %%s, type: %%s, cursor: %%s\n",
item.Event.ID, item.Event.Type, item.Cursor)
received++
if received == 3 {
break
}
}`)
	return nil
}
