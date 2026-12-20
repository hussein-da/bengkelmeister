import { iceServers } from './ice';

// sprachverbindung zwischen meister und handy über webrtc, der relay dient nur der signalisierung
type Signal = { kind: 'offer'; sdp: string } | { kind: 'answer'; sdp: string } | { kind: 'ice'; candidate: RTCIceCandidateInit };

export class VoiceLink {
  private peers = new Map<string, RTCPeerConnection>();
  private pendingIce = new Map<string, RTCIceCandidateInit[]>();
  localStream: MediaStream | null = null;

  constructor(
    private readonly send: (to: string, data: Signal) => void,
    private readonly onStream: (stream: MediaStream, from: string) => void,
    private readonly onState?: (id: string, state: RTCPeerConnectionState) => void,
  ) {}

  private async create(id: string): Promise<RTCPeerConnection> {
    this.close(id);
    // im lokalen netz reichen die adressen der geräte, im internet hilft der stun-server (STUN_URLS). ohne turn kann es in strengen netzen scheitern, dann gilt die wiedergabe
    const pc = new RTCPeerConnection({ iceServers: await iceServers() });
    // während des wartens kann ein neuer anruf begonnen haben
    this.peers.get(id)?.close();
    pc.onicecandidate = (e) => e.candidate && this.send(id, { kind: 'ice', candidate: e.candidate.toJSON() });
    pc.ontrack = (e) => this.onStream(e.streams[0] ?? new MediaStream([e.track]), id);
    pc.onconnectionstatechange = () => this.onState?.(id, pc.connectionState);
    this.localStream?.getTracks().forEach((t) => pc.addTrack(t, this.localStream!));
    this.peers.set(id, pc);
    return pc;
  }

  has(id: string): boolean {
    return this.peers.has(id);
  }

  // der meister ruft ein handy an
  async call(id: string): Promise<void> {
    const pc = await this.create(id);
    // ohne eigenes mikrofon bleibt die richtung nur empfangen
    if (!this.localStream) pc.addTransceiver('audio', { direction: 'recvonly' });
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    if (offer.sdp) this.send(id, { kind: 'offer', sdp: offer.sdp });
  }

  async handle(from: string, data: unknown): Promise<void> {
    const s = data as Signal;
    if (!s || typeof s !== 'object') return;
    if (s.kind === 'offer') {
      const pc = await this.create(from);
      await pc.setRemoteDescription({ type: 'offer', sdp: s.sdp });
      await this.flushIce(from, pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (answer.sdp) this.send(from, { kind: 'answer', sdp: answer.sdp });
    } else if (s.kind === 'answer') {
      const pc = this.peers.get(from);
      if (!pc) return;
      await pc.setRemoteDescription({ type: 'answer', sdp: s.sdp });
      await this.flushIce(from, pc);
    } else if (s.kind === 'ice') {
      const pc = this.peers.get(from);
      if (pc?.remoteDescription) await pc.addIceCandidate(s.candidate).catch(() => undefined);
      else this.pendingIce.set(from, [...(this.pendingIce.get(from) ?? []), s.candidate]);
    }
  }

  private async flushIce(id: string, pc: RTCPeerConnection): Promise<void> {
    for (const c of this.pendingIce.get(id) ?? []) await pc.addIceCandidate(c).catch(() => undefined);
    this.pendingIce.delete(id);
  }

  close(id?: string): void {
    const ids = id ? [id] : [...this.peers.keys()];
    for (const key of ids) {
      this.peers.get(key)?.close();
      this.peers.delete(key);
      this.pendingIce.delete(key);
    }
  }
}
