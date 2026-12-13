# Calls

`CallsClient` answers and places WhatsApp calls from a PHP process, with audio and video. Install `phrity/websocket` next to `polymorfa/sdk`.

Use a project token, a team key or a client token. Keep server credentials in the PHP process. For calls in a browser, use the Polymorfa Web Components with a client token from your server.

```php
use Polymorfa\{Credential, CallsClient, CallsOptions, CallsTokenSource};

$calls = new CallsClient(
    new CallsTokenSource(Credential::projectToken((string) getenv('POLYMORFA_PROJECT_TOKEN'))),
    new CallsOptions(connection: 'support', region: 'eu'),
);
$calls->connect();
try {
    while (true) {
        foreach ($calls->poll(0.05) as $event) {
            if ($event->type === 'incoming') {
                $event->call?->answer(exclusive: false, video: false);
            }
            if ($event->type === 'audio') {
                // $event->value is an AudioFrame with signed 16-bit PCM samples.
            }
        }
    }
} finally {
    $calls->disconnect();
}
```

`region` must match the region of the Connection. The default is `eu`.

## The polling loop

Your application calls `poll()` again and again while calls are active. Each call reads events, sends heartbeats, renews credentials and reconnects. The SDK starts no background work, so a process that stops polling stops its calls.

The argument of `poll()` is the number of seconds to wait for data. Connecting, control messages and HTTP requests have their own time limits in `CallsOptions`.

## Answer and place calls

`placePhone()`, `placeParticipants()` and `placeGroup()` return a `Call`.

An incoming call has `answered`, `answeredBy`, `exclusive`, `claimedByOther` and `canJoin`. Use `answer()` to take it, or `join()` to enter a call that someone already answered and did not claim. When another participant has claimed the call, `claimedByOther` is true and you cannot answer or join it.

A call also has `reject()`, `leave()`, `end()`, `invite()`, `ring()`, `sendReaction()` and `setHandRaised()`.

`disconnect()` leaves answered calls, ends outgoing calls that still ring, and ignores incoming calls that nobody answered.

## Audio and video

- `writeAudio()` sends signed 16-bit PCM samples. `$call->sampleRate` is the rate to use.
- `writeVideo()` sends an encoded H.264 `VideoFrame`.
- Incoming audio and video arrive as `audio` and `video` events.

`participants`, `videoSources`, `remoteAudioMuted` and the raised-hand state follow the call. An incoming `VideoFrame` has a source handle, a timestamp in microseconds and a keyframe flag. `video_source` events carry a `CallVideoSource`, and `video_source_removed` events carry its handle. After a `keyframe_request` event, send the decoder configuration and a keyframe in your next write.

The SDK does not capture, encode, decode or play media. Connect your own tools to these frames.

`setMediaState(audioMuted: true)` waits until the server confirms the change. `audioMuted`, `videoEnabled` and `screenSharing` change after that. If the command times out, its outcome is unknown and the SDK does not send it again.

## Waiting rooms

`$call->waitingRoom` shows whether approval is required and who is waiting. A host uses `setApprovalRequired()`, `admitParticipant()` and `denyParticipant()` with the public ID of the waiting person. A guest chooses their own display name, so never use it to decide access.

If a command times out or the connection drops, read the new waiting-room state before you try again.

## Reconnection

When media drops, the call reconnects with the same `connectionId` and restores the mute and camera state. It never sends audio, video or reactions again. `maxMediaReattach` limits the attempts. An expired credential is renewed. A call that ended or that someone else claimed does not reconnect.

## Credentials that expire

Give `CallsTokenSource` a closure that takes a `CallsTokenRequest` and returns a `CallsToken` or a `Credential`. `expiresAt` is in Unix seconds. The source keeps the token until shortly before it expires and shares one request between callers.

The closure can suspend a Fiber while it waits. Call `CallsTokenSource::poll()` from your scheduler to continue it. An ordinary closure needs no Fiber.

The credential travels in the first WebSocket frame, never in the URL or the headers. If you pass your own `connector`, keep it that way.

## Call reports

The SDK sends short technical reports about call quality and errors. They contain numbers and fixed error names, and they do not affect the call. Set `diagnostics: false` in `CallsOptions` to turn them off.
