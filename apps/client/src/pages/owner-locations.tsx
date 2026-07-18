// DEPRECATED: Use pages/locations.tsx instead
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import type { Location } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Plus, Search, MapPin, Users, Maximize } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export default function OwnerLocations() {
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [, navigate] = useLocation();

  const { data: locations = [], isLoading } = useQuery<Location[]>({
    queryKey: ["/api/locations"],
  });

  const filteredLocations = locations.filter(location =>
    location.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    location.metadata?.address?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Управление локациями</h1>
          <p className="text-muted-foreground">Назначение локаций для событий</p>
        </div>
        <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
          <DialogTrigger asChild>
            <Button data-testid="button-create-location">
              <Plus className="h-4 w-4 mr-2" />
              Добавить локацию
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[500px]">
            <DialogHeader>
              <DialogTitle>Добавить новую локацию</DialogTitle>
              <DialogDescription>
                Заполните информацию о локации
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="location-name">Название</Label>
                <Input id="location-name" placeholder="Зал D" data-testid="input-location-name" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="location-description">Описание</Label>
                <Input id="location-description" placeholder="Универсальный зал" data-testid="input-location-description" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="location-capacity">Вместимость</Label>
                  <Input id="location-capacity" type="number" placeholder="20" data-testid="input-location-capacity" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="location-area">Площадь (кв.м)</Label>
                  <Input id="location-area" type="number" placeholder="80" data-testid="input-location-area" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="location-floor">Этаж</Label>
                  <Input id="location-floor" placeholder="2" data-testid="input-location-floor" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="location-address">Адрес</Label>
                  <Input id="location-address" placeholder="2 этаж, главное здание" data-testid="input-location-address" />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)}>
                Отмена
              </Button>
              <Button onClick={() => {
                console.log("Create location");
                setIsCreateDialogOpen(false);
              }} data-testid="button-submit-location">
                Создать
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Поиск локаций..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
            data-testid="input-search-locations"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center min-h-[200px]">
          <div className="text-muted-foreground">Загрузка...</div>
        </div>
      ) : filteredLocations.length === 0 ? (
        <div className="flex flex-col items-center justify-center min-h-[200px] gap-4">
          <div className="text-muted-foreground">
            {searchQuery ? "Локации не найдены" : "Нет доступных локаций"}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredLocations.map((location) => (
            <Card 
              key={location.id} 
              className="hover-elevate active-elevate-2 cursor-pointer"
              onClick={() => navigate(`/locations/${location.id}`)}
              data-testid={`card-location-${location.id}`}
            >
              <CardHeader className="pb-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-md bg-primary/10">
                    <MapPin className="h-6 w-6 text-primary" />
                  </div>
                  <div className="flex-1">
                    <h3 className="font-semibold text-lg">{location.name}</h3>
                    <p className="text-sm text-muted-foreground">{location.metadata?.address || "—"}</p>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {/* Мок: description пока не реализован в API */}
                {(location as any).description && (
                  <p className="text-sm text-muted-foreground line-clamp-2">
                    {(location as any).description}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex items-center gap-2 text-sm">
                    <div className="flex h-8 w-8 items-center justify-center rounded-md bg-muted">
                      <Users className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Вместимость</div>
                      <div className="font-medium">{location.metadata?.capacity || "—"}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <div className="flex h-8 w-8 items-center justify-center rounded-md bg-muted">
                      <Maximize className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Площадь</div>
                      <div className="font-medium">{location.metadata?.area ? `${location.metadata.area} м²` : "—"}</div>
                    </div>
                  </div>
                </div>
                {location.metadata?.equipment && location.metadata.equipment.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {location.metadata.equipment.slice(0, 3).map((item: string, index: number) => (
                      <Badge key={index} variant="secondary" className="text-xs">
                        {item}
                      </Badge>
                    ))}
                    {location.metadata.equipment.length > 3 && (
                      <Badge variant="outline" className="text-xs">
                        +{location.metadata.equipment.length - 3}
                      </Badge>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
