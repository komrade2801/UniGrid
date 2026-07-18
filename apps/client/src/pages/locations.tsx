import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Plus, AlertTriangle, Search, MapPin, Users, Maximize, Trash2, X, Check, ChevronsUpDown } from "lucide-react";
import { useLocation } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { COMMON_EQUIPMENT, COMMON_AMENITIES } from "@/lib/location-constants";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { type Location } from "@shared/schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useCan } from "@/hooks/use-permissions";
import { PermissionGate } from "@/components/permission-gate";

// Схема валидации для формы локации
const locationFormSchema = z.object({
  name: z.string().min(1, "Название локации обязательно"),
  address: z.string().optional(),
  description: z.string().optional(),
  capacity: z.number().min(0, "Вместимость не может быть отрицательной").optional(),
  area: z.number().min(0, "Площадь не может быть отрицательной").optional(),
  floor: z.string().optional(),
  equipment: z.array(z.string()).optional(),
  amenities: z.array(z.string()).optional(),
});

type LocationFormData = z.infer<typeof locationFormSchema>;

/**
 * Универсальная страница управления локациями
 * Адаптируется под разрешения пользователя через PermissionGate
 */
export default function Locations() {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<Location | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [locationToDelete, setLocationToDelete] = useState<Location | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [, navigate] = useLocation();
  const { toast } = useToast();

  // Состояние для управления оборудованием и удобствами
  const [equipmentItems, setEquipmentItems] = useState<string[]>([]);
  const [amenitiesItems, setAmenitiesItems] = useState<string[]>([]);
  const [equipmentInputValue, setEquipmentInputValue] = useState("");
  const [amenitiesInputValue, setAmenitiesInputValue] = useState("");
  const [equipmentSearchOpen, setEquipmentSearchOpen] = useState(false);
  const [amenitiesSearchOpen, setAmenitiesSearchOpen] = useState(false);

  // Разрешения определяют доступные действия
  const canCreate = useCan("locations.create");
  const canEdit = useCan("locations.edit");
  const canDelete = useCan("locations.delete");

  // Backend автоматически фильтрует по scope
  const { data: locations = [], isLoading: locationsLoading } = useQuery<Location[]>({
    queryKey: ["/api/locations"],
  });

  // Фильтрация по поисковому запросу
  const filteredLocations = locations.filter((location) => {
    const query = searchQuery.toLowerCase();
    const name = location.name.toLowerCase();
    const address = location.metadata?.address?.toLowerCase() || "";
    return name.includes(query) || address.includes(query);
  });

  // Фильтруем варианты для поиска оборудования
  const filteredEquipment = useMemo(() => {
    if (!equipmentInputValue) return COMMON_EQUIPMENT.filter(item => !equipmentItems.includes(item));
    const query = equipmentInputValue.toLowerCase();
    return COMMON_EQUIPMENT.filter(item => 
      item.toLowerCase().includes(query) && !equipmentItems.includes(item)
    );
  }, [equipmentInputValue, equipmentItems]);

  // Фильтруем варианты для поиска удобств
  const filteredAmenities = useMemo(() => {
    if (!amenitiesInputValue) return COMMON_AMENITIES.filter(item => !amenitiesItems.includes(item));
    const query = amenitiesInputValue.toLowerCase();
    return COMMON_AMENITIES.filter(item => 
      item.toLowerCase().includes(query) && !amenitiesItems.includes(item)
    );
  }, [amenitiesInputValue, amenitiesItems]);

  // Обработчики для оборудования
  const handleAddEquipment = (item: string) => {
    const trimmedItem = item.trim();
    if (trimmedItem && !equipmentItems.includes(trimmedItem)) {
      setEquipmentItems([...equipmentItems, trimmedItem]);
      setEquipmentInputValue("");
      setEquipmentSearchOpen(false);
    }
  };

  const handleRemoveEquipment = (item: string) => {
    setEquipmentItems(equipmentItems.filter(i => i !== item));
  };

  const handleAddEquipmentFromInput = () => {
    if (equipmentInputValue.trim()) {
      handleAddEquipment(equipmentInputValue);
    }
  };

  // Обработчики для удобств
  const handleAddAmenity = (item: string) => {
    const trimmedItem = item.trim();
    if (trimmedItem && !amenitiesItems.includes(trimmedItem)) {
      setAmenitiesItems([...amenitiesItems, trimmedItem]);
      setAmenitiesInputValue("");
      setAmenitiesSearchOpen(false);
    }
  };

  const handleRemoveAmenity = (item: string) => {
    setAmenitiesItems(amenitiesItems.filter(i => i !== item));
  };

  const handleAddAmenityFromInput = () => {
    if (amenitiesInputValue.trim()) {
      handleAddAmenity(amenitiesInputValue);
    }
  };

  const form = useForm<LocationFormData>({
    resolver: zodResolver(locationFormSchema),
    defaultValues: {
      name: "",
      address: "",
      description: "",
      capacity: undefined,
      area: undefined,
      floor: "",
      equipment: [],
      amenities: [],
    },
  });

  const createLocationMutation = useMutation({
    mutationFn: async (data: LocationFormData) => {
      return await apiRequest("POST", "/api/locations", {
        name: data.name,
        metadata: {
          address: data.address,
          capacity: data.capacity,
          area: data.area,
          floor: data.floor,
          notes: data.description,
          equipment: equipmentItems.length > 0 ? equipmentItems : undefined,
          amenities: amenitiesItems.length > 0 ? amenitiesItems : undefined,
        },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] === "/api/locations" });
      toast({ title: "Локация создана успешно" });
      setIsDialogOpen(false);
      form.reset();
    },
    onError: (error: any) => {
      toast({ 
        title: "Ошибка создания локации", 
        description: error?.message || "Не удалось создать локацию",
        variant: "destructive" 
      });
    },
  });

  const updateLocationMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: LocationFormData }) => {
      return await apiRequest("PUT", `/api/locations/${id}`, {
        name: data.name,
        metadata: {
          address: data.address,
          capacity: data.capacity,
          area: data.area,
          floor: data.floor,
          notes: data.description,
          equipment: equipmentItems.length > 0 ? equipmentItems : undefined,
          amenities: amenitiesItems.length > 0 ? amenitiesItems : undefined,
        },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] === "/api/locations" });
      toast({ title: "Локация обновлена успешно" });
      setIsDialogOpen(false);
      setEditingLocation(null);
      form.reset();
    },
    onError: (error: any) => {
      toast({ 
        title: "Ошибка обновления локации", 
        description: error?.message || "Не удалось обновить локацию",
        variant: "destructive" 
      });
    },
  });

  const deleteLocationMutation = useMutation({
    mutationFn: async (id: string) => {
      return await apiRequest("DELETE", `/api/locations/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] === "/api/locations" });
      toast({ title: "Локация удалена успешно" });
    },
    onError: (error: any) => {
      // Обработка ошибки конфликта (409)
      if (error?.status === 409 || error?.response?.status === 409) {
        const errorData = error?.response?.data || error?.data;
        const message = errorData?.message || "Локация используется в группах или событиях. Сначала удалите или измените связанные записи.";
        toast({ 
          title: "Невозможно удалить локацию", 
          description: message,
          variant: "destructive",
          duration: 5000
        });
      } else {
        toast({ 
          title: "Ошибка удаления локации", 
          description: error?.message || "Не удалось удалить локацию",
          variant: "destructive" 
        });
      }
    },
  });

  const handleCreateLocation = () => {
    setEditingLocation(null);
    setEquipmentItems([]);
    setAmenitiesItems([]);
    setEquipmentInputValue("");
    setAmenitiesInputValue("");
    form.reset({
      name: "",
      address: "",
      description: "",
      capacity: undefined,
      area: undefined,
      floor: "",
      equipment: [],
      amenities: [],
    });
    setIsDialogOpen(true);
  };

  const handleEditLocation = (location: Location) => {
    setEditingLocation(location);
    const equipmentArray = location.metadata?.equipment || [];
    const amenitiesArray = location.metadata?.amenities || [];
    setEquipmentItems(equipmentArray);
    setAmenitiesItems(amenitiesArray);
    setEquipmentInputValue("");
    setAmenitiesInputValue("");
    form.reset({
      name: location.name,
      address: location.metadata?.address || "",
      description: location.metadata?.notes || "",
      capacity: location.metadata?.capacity,
      area: location.metadata?.area,
      floor: location.metadata?.floor || "",
      equipment: equipmentArray,
      amenities: amenitiesArray,
    });
    setIsDialogOpen(true);
  };

  const handleDeleteLocation = (location: Location) => {
    setLocationToDelete(location);
    setDeleteDialogOpen(true);
  };

  const confirmDelete = () => {
    if (locationToDelete) {
      deleteLocationMutation.mutate(locationToDelete.id);
      setDeleteDialogOpen(false);
      setLocationToDelete(null);
    }
  };

  const handleSubmit = (data: LocationFormData) => {
    // Синхронизируем состояние с данными формы
    const submitData = {
      ...data,
      equipment: equipmentItems,
      amenities: amenitiesItems,
    };
    if (editingLocation) {
      updateLocationMutation.mutate({ id: editingLocation.id, data: submitData });
    } else {
      createLocationMutation.mutate(submitData);
    }
  };

  if (locationsLoading) {
    return (
      <div className="p-8">
        <div className="text-muted-foreground">Загрузка...</div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">Локации</h1>
          <p className="text-muted-foreground mt-1 text-sm sm:text-base">
            Управление локациями для занятий
          </p>
        </div>
        
        <PermissionGate permission="locations.create">
          <Button 
            onClick={handleCreateLocation} 
            data-testid="button-create-location" 
            className="w-full sm:w-auto"
          >
            <Plus className="w-4 h-4 mr-2" />
            Создать локацию
          </Button>
        </PermissionGate>
      </div>

      {/* Поиск */}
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

      <Card>
        <CardHeader>
          <CardTitle>Список локаций</CardTitle>
          <CardDescription>Всего локаций: {filteredLocations.length}</CardDescription>
        </CardHeader>
        <CardContent>
          {filteredLocations.length === 0 ? (
            <div className="text-center text-muted-foreground py-8">
              {searchQuery ? "Локации не найдены" : "Нет доступных локаций"}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] gap-4">
              {filteredLocations.map((location) => (
                <Card
                  key={location.id}
                  className="hover-elevate active-elevate-2 cursor-pointer w-full"
                  onClick={() => navigate(`/locations/${location.id}`)}
                  data-testid={`card-location-${location.id}`}
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-start gap-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-md bg-primary/10 flex-shrink-0">
                        <MapPin className="h-6 w-6 text-primary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold text-lg break-words line-clamp-2 hyphens-auto">
                          {location.name}
                        </h3>
                        <p className="text-sm text-muted-foreground truncate mt-1">
                          {location.metadata?.address || "—"}
                        </p>
                      </div>
                      <PermissionGate permission="locations.delete">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive hover:text-destructive flex-shrink-0"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteLocation(location);
                          }}
                          data-testid={`button-delete-location-${location.id}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </PermissionGate>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {location.metadata?.notes && (
                      <p className="text-sm text-muted-foreground line-clamp-2">
                        {location.metadata.notes}
                      </p>
                    )}
                    {/* Временно скрыто: Вместимость, Площадь, Оборудование */}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Диалог создания/редактирования локации */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingLocation ? "Редактировать локацию" : "Создать локацию"}
            </DialogTitle>
            <DialogDescription>
              {editingLocation 
                ? "Внесите изменения в данные локации"
                : "Заполните форму для создания новой локации"
              }
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4 px-1">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Название локации <span className="text-destructive">*</span></FormLabel>
                    <FormControl>
                      <Input {...field} placeholder="Например: Зал D" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="address"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Адрес</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder="2 этаж, главное здание" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Описание</FormLabel>
                    <FormControl>
                      <Textarea 
                        {...field} 
                        placeholder="Описание локации, особенности и т.д."
                        rows={3}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {/* Временно скрыто: Вместимость, Площадь, Этаж, Оборудование, Удобства */}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setIsDialogOpen(false);
                    form.reset();
                    setEditingLocation(null);
                    setEquipmentItems([]);
                    setAmenitiesItems([]);
                    setEquipmentInputValue("");
                    setAmenitiesInputValue("");
                  }}
                >
                  Отмена
                </Button>
                <Button type="submit" disabled={createLocationMutation.isPending || updateLocationMutation.isPending}>
                  {editingLocation ? "Сохранить" : "Создать"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Диалог подтверждения удаления */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-destructive/10">
                <AlertTriangle className="h-5 w-5 text-destructive" />
              </div>
              <AlertDialogTitle>Удалить локацию?</AlertDialogTitle>
            </div>
            <AlertDialogDescription className="mt-1">
              Вы уверены, что хотите удалить локацию{" "}
              <span className="font-semibold text-foreground">
                {locationToDelete?.name || ""}
              </span>
              ? Это действие нельзя отменить. Локация будет удалена безвозвратно.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setLocationToDelete(null)}>
              Отмена
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteLocationMutation.isPending}
            >
              {deleteLocationMutation.isPending ? "Удаление..." : "Удалить"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

