import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Trader, TraderStatus } from "@/types/dashboard";

interface TraderEditDialogProps {
  trader: Trader | null;
  onClose: () => void;
  onSaved: () => void;
}

/** Manual / webhook-override entry point for a trader's daily ledger. */
export function TraderEditDialog({ trader, onClose, onSaved }: TraderEditDialogProps) {
  const [pnl, setPnl] = useState("");
  const [wins, setWins] = useState("");
  const [losses, setLosses] = useState("");
  const [ticker, setTicker] = useState("");
  const [status, setStatus] = useState<TraderStatus>("OFF");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (trader) {
      setPnl((trader.pnlCents / 100).toFixed(2));
      setWins(String(trader.wins));
      setLosses(String(trader.losses));
      setTicker(trader.ticker);
      setStatus(trader.status);
      setError(null);
    }
  }, [trader]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!trader) return;
    const pnlNum = Number(pnl);
    const winsNum = Number(wins);
    const lossesNum = Number(losses);
    if (!Number.isFinite(pnlNum) || !Number.isInteger(winsNum) || !Number.isInteger(lossesNum) || winsNum < 0 || lossesNum < 0) {
      setError("P&L must be a number; wins/losses must be non-negative integers.");
      return;
    }
    if (!ticker.trim()) {
      setError("Ticker is required.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/traders/${trader.slug}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pnlCents: Math.round(pnlNum * 100),
          wins: winsNum,
          losses: lossesNum,
          ticker: ticker.trim(),
          status,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `HTTP ${res.status}`);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={trader !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="border-[#1E2636] bg-[#141923] text-[#E6EAF2] sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-mono tracking-wide">
            Update ledger — {trader?.name}
          </DialogTitle>
          <DialogDescription className="text-[#8B94A7]">
            Manual override for today's realized P&L. Equivalent to editing the
            ingest pipeline's <code className="font-mono text-[#38BDF8]">traders_pnl.json</code>.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="pnl" className="text-[#8B94A7]">Realized P&L (USD)</Label>
              <Input
                id="pnl"
                inputMode="decimal"
                value={pnl}
                onChange={(e) => setPnl(e.target.value)}
                className="border-[#1E2636] bg-[#0B0E14] font-mono text-[#E6EAF2]"
                placeholder="-185.00"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wins" className="text-[#8B94A7]">Wins</Label>
              <Input
                id="wins"
                inputMode="numeric"
                value={wins}
                onChange={(e) => setWins(e.target.value)}
                className="border-[#1E2636] bg-[#0B0E14] font-mono text-[#E6EAF2]"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="losses" className="text-[#8B94A7]">Losses</Label>
              <Input
                id="losses"
                inputMode="numeric"
                value={losses}
                onChange={(e) => setLosses(e.target.value)}
                className="border-[#1E2636] bg-[#0B0E14] font-mono text-[#E6EAF2]"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ticker" className="text-[#8B94A7]">Primary ticker</Label>
              <Input
                id="ticker"
                value={ticker}
                onChange={(e) => setTicker(e.target.value.toUpperCase())}
                className="border-[#1E2636] bg-[#0B0E14] font-mono uppercase text-[#E6EAF2]"
                maxLength={16}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[#8B94A7]">Stream status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as TraderStatus)}>
                <SelectTrigger className="border-[#1E2636] bg-[#0B0E14] font-mono text-[#E6EAF2]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="border-[#1E2636] bg-[#141923] text-[#E6EAF2]">
                  <SelectItem value="LIVE">LIVE</SelectItem>
                  <SelectItem value="RECAP">RECAP</SelectItem>
                  <SelectItem value="OFF">OFF</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          {error && (
            <p role="alert" className="rounded-sm border border-[#FF5252]/40 bg-[#FF5252]/10 px-3 py-2 text-xs text-[#FF5252]">
              {error}
            </p>
          )}
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="border-[#1E2636] bg-transparent text-[#8B94A7] hover:bg-[#1E2636]/50 hover:text-[#E6EAF2]"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={saving}
              className="bg-[#38BDF8] font-semibold text-[#0B0E14] hover:bg-[#38BDF8]/85"
            >
              {saving ? "Saving…" : "Save ledger"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
