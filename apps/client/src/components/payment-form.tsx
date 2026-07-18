import { useState } from "react";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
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
import { CreditCard, Wallet } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface PaymentFormProps {
  amount: number;
  description: string;
  onPaymentComplete?: () => void;
}

export function PaymentForm({ amount, description, onPaymentComplete }: PaymentFormProps) {
  const [paymentMethod, setPaymentMethod] = useState("card");
  const [processing, setProcessing] = useState(false);
  const { toast } = useToast();

  const handlePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setProcessing(true);
    
    // Имитация обработки платежа
    setTimeout(() => {
      setProcessing(false);
      toast({
        title: "Оплата успешна!",
        description: `Платёж на сумму ₽${amount.toLocaleString()} обработан`,
      });
      onPaymentComplete?.();
    }, 1500);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Оплата занятий</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <form onSubmit={handlePayment}>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border p-4">
            <span className="text-sm font-medium">Сумма к оплате:</span>
            <span className="text-2xl font-bold" data-testid="text-payment-amount">
              ₽{amount.toLocaleString()}
            </span>
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="payment-method">Способ оплаты</Label>
            <Select value={paymentMethod} onValueChange={setPaymentMethod}>
              <SelectTrigger id="payment-method" data-testid="select-payment-method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="card">
                  <div className="flex items-center gap-2">
                    <CreditCard className="h-4 w-4" />
                    <span>Банковская карта</span>
                  </div>
                </SelectItem>
                <SelectItem value="wallet">
                  <div className="flex items-center gap-2">
                    <Wallet className="h-4 w-4" />
                    <span>Электронный кошелёк</span>
                  </div>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {paymentMethod === "card" && (
            <>
              <div className="space-y-2">
                <Label htmlFor="card-number">Номер карты</Label>
                <Input
                  id="card-number"
                  placeholder="1234 5678 9012 3456"
                  data-testid="input-card-number"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="expiry">Срок действия</Label>
                  <Input
                    id="expiry"
                    placeholder="MM/YY"
                    data-testid="input-card-expiry"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="cvv">CVV</Label>
                  <Input
                    id="cvv"
                    placeholder="123"
                    data-testid="input-card-cvv"
                  />
                </div>
              </div>
            </>
          )}
        </CardContent>
        <CardFooter>
          <Button
            type="submit"
            className="w-full"
            disabled={processing}
            data-testid="button-pay"
          >
            {processing ? "Обработка..." : `Оплатить ₽${amount.toLocaleString()}`}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
