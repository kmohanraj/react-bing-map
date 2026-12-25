import { useCallback, useEffect, useRef } from "react";
import { TPushPin, TContent, TMapView, TLocation, TRouteMode } from "../type/component.type";

const DEFAULT_CENTER_LOCATION: [number, number] = [0, 0];
const DEFAULT_PUSH_PINS: TPushPin[] = [];
const DEFAULT_MAP_POSITION = { north: 49.234, south: 24.175, east: -65.573, west: -125.778 };
const DEFAULT_INFO_BOX_STYLE = { maxWidth: 600, maxHeight: 450 };

const useBingMaps = ({
  mapId,
  mapType = "",
  bingKey = "",
  centerLocation = DEFAULT_CENTER_LOCATION,
  zoom = 0,
  pushPins = DEFAULT_PUSH_PINS,
  pushPinIcon = "",
  showScalebar = true,
  showCopyright = true,
  showLogo = true,
  disableZooming = false,
  showBreadcrumb = true,
  showLocateMeButton = true,
  showZoomButtons = true,
  showMapTypeSelector = true,
  mapPosition = DEFAULT_MAP_POSITION,
  infoBoxStyle = DEFAULT_INFO_BOX_STYLE,
  source,
  destination,
  showRoute = false,
  routeMode = 'driving' as TRouteMode,
  useGPS = false,
  onGPSLocationFound,
  onGPSError,
  onRouteCalculated,
}: TMapView & { mapId: string }): (() => void) => {
  const myWindow = window as any;
  const onGPSLocationFoundRef = useRef(onGPSLocationFound);
  const onGPSErrorRef = useRef(onGPSError);
  const onRouteCalculatedRef = useRef(onRouteCalculated);
  const mapRef = useRef<any>(null);
  const mapRenderTokenRef = useRef(0);

  const isValidCoordinate = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value);

  const isValidLocation = (location?: TLocation) => {
    if (!location) {
      return false;
    }

    return (
      isValidCoordinate(location.latitude) &&
      isValidCoordinate(location.longitude) &&
      location.latitude >= -90 &&
      location.latitude <= 90 &&
      location.longitude >= -180 &&
      location.longitude <= 180
    );
  };

  const safePushEntity = (map: any, entity: any, isRouteActive?: () => boolean) => {
    if (!entity || !map?.entities || typeof map.entities.push !== "function") {
      return false;
    }

    if (isRouteActive && !isRouteActive()) {
      return false;
    }

    try {
      map.entities.push(entity);
      return true;
    } catch (error) {
      console.error("Unable to push map entity:", error);
      return false;
    }
  };

  useEffect(() => {
    onGPSLocationFoundRef.current = onGPSLocationFound;
  }, [onGPSLocationFound]);

  useEffect(() => {
    onGPSErrorRef.current = onGPSError;
  }, [onGPSError]);

  useEffect(() => {
    onRouteCalculatedRef.current = onRouteCalculated;
  }, [onRouteCalculated]);

  useEffect(() => {
    return () => {
      mapRenderTokenRef.current += 1;

      try {
        mapRef.current?.dispose?.();
      } catch (error) {
        console.error("Error while disposing map:", error);
      }

      mapRef.current = null;
    };
  }, []);

  const initMap = useCallback(() => {
    const Maps = myWindow.Microsoft?.Maps;

    if (!Maps) {
      return;
    }

    const mapElement = document.getElementById(mapId);

    if (!mapElement) {
      return;
    }

    mapRenderTokenRef.current += 1;
    const currentMapToken = mapRenderTokenRef.current;

    try {
      mapRef.current?.dispose?.();
    } catch (error) {
      console.error("Error while disposing previous map:", error);
    }

    mapRef.current = null;

    const center = new Maps.Location(centerLocation[0], centerLocation[1]);
    const map = new Maps.Map(mapElement, {
      credentials: bingKey,
      center: center,
      ...(zoom > 0
        ? { zoom }
        : pushPins.length > 0 && mapPosition === DEFAULT_MAP_POSITION
          ? { zoom: getZoomLevel(100, centerLocation[0], 350, 250) }
          : {
              bounds: Maps.LocationRect.fromEdges(
                mapPosition.north,
                mapPosition.west,
                mapPosition.south,
                mapPosition.east
              ),
            }),
      mapTypeId: Maps.MapTypeId[mapType],
      showScalebar: showScalebar,
      showCopyright: showCopyright,
      showLogo: showLogo,
      disableZooming: disableZooming,
      showBreadcrumb: showBreadcrumb,
      showLocateMeButton: showLocateMeButton,
      showZoomButtons: showZoomButtons,
      showMapTypeSelector: showMapTypeSelector,
    });
    mapRef.current = map;

    const isMapActive = () =>
      currentMapToken === mapRenderTokenRef.current && mapRef.current === map;

    const infoBox = new Maps.Infobox(map.getCenter(), {
      visible: false,
    });

    infoBox.setMap(map);
    addPushPins(infoBox, map, Maps, pushPins);

    if (showRoute && source && destination && !useGPS) {
      renderRoute(map, Maps, source, destination, bingKey, routeMode, isMapActive);
    }

    // Request GPS location if enabled
    if (useGPS && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const gpsLocation = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          };
          console.log("GPS location found:", gpsLocation);

          // Add GPS location pin
          const gpsPin = new Maps.Pushpin(
            new Maps.Location(gpsLocation.latitude, gpsLocation.longitude),
            {
              color: new Maps.Color(255, 0, 0, 255),
              title: "Current Location (GPS)",
            }
          );
          safePushEntity(map, gpsPin, isMapActive);

          if (showRoute && destination) {
            renderRoute(map, Maps, gpsLocation, destination, bingKey, routeMode, isMapActive);
          } else {
            // Center map on GPS location
            if (isMapActive()) {
              map.setView({
                center: new Maps.Location(gpsLocation.latitude, gpsLocation.longitude),
                zoom: 14,
              });
            }
          }

          onGPSLocationFoundRef.current?.(gpsLocation);
        },
        (error) => {
          const errorMsg = `GPS Error: ${error.message}`;
          console.error(errorMsg);
          onGPSErrorRef.current?.(errorMsg);

          if (showRoute && source && destination) {
            renderRoute(map, Maps, source, destination, bingKey, routeMode, isMapActive);
          }
        },
        { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
      );
    } else if (showRoute && source && destination) {
      if (useGPS) {
        onGPSErrorRef.current?.("GPS Error: Geolocation is not supported by this browser.");
      }

      renderRoute(map, Maps, source, destination, bingKey, routeMode, isMapActive);
    }
  }, [
    bingKey,
    centerLocation,
    destination,
    disableZooming,
    infoBoxStyle,
    mapId,
    mapPosition,
    mapType,
    pushPinIcon,
    pushPins,
    routeMode,
    showBreadcrumb,
    showCopyright,
    showLocateMeButton,
    showLogo,
    showMapTypeSelector,
    showRoute,
    showScalebar,
    showZoomButtons,
    source,
    useGPS,
    zoom,
  ]);

  const addPushPins = (
    infoBox: any,
    map: any,
    Maps: any,
    pushPins: TPushPin[]
  ) => {
    pushPins?.forEach((item: TPushPin) => {
      const pin = new Maps.Pushpin(item.location, {
        icon: item.icon || pushPinIcon,
        ...(item.anchor ? { anchor: new Maps.Point(item.anchor.x, item.anchor.y) } : {}),
      });

      if (item.onClick) {
        Maps.Events.addHandler(pin, "click", item.onClick);
        map.entities.push(pin);
        return;
      }
      const data: TContent = item.content;
      handleOnInfoBox(data, infoBox, map, Maps, pin);
    });
  };

  const handleOnInfoBox = (
    data: TContent,
    infoBox: any,
    map: any,
    Maps: any,
    pin: any
  ) => {
    Maps.Events.addHandler(pin, "click", (e: any) => {
      infoBox.setOptions({
        visible: true,
        ...infoBoxStyle,
        location: e.target.getLocation(),
        title: data.title,
        description: data.description,
      });
    });
    map.entities.push(pin);
  };

  const getZoomLevel = (
    radius: number,
    latitude: number,
    heightOfMapInPixels: number,
    widthOfMapInPixels: number
  ) => {
    const range = radius * 1.6 * 1000;
    const limitBoundPixels = Math.min(heightOfMapInPixels, widthOfMapInPixels);
    const zoom = Math.floor(
      Math.log(
        (156543.03392 * Math.cos((latitude * Math.PI) / 180)) /
          (range / limitBoundPixels)
      ) / Math.log(2)
    );
    return zoom;
  };

  const calculateStraightLineDistance = (
    sourceLocation: TLocation,
    destinationLocation: TLocation
  ) => {
    const earthRadiusInKilometers = 6371;
    const latitudeDifference = ((destinationLocation.latitude - sourceLocation.latitude) * Math.PI) / 180;
    const longitudeDifference = ((destinationLocation.longitude - sourceLocation.longitude) * Math.PI) / 180;
    const sourceLatitude = (sourceLocation.latitude * Math.PI) / 180;
    const destinationLatitude = (destinationLocation.latitude * Math.PI) / 180;
    const haversineValue =
      Math.sin(latitudeDifference / 2) * Math.sin(latitudeDifference / 2) +
      Math.cos(sourceLatitude) *
        Math.cos(destinationLatitude) *
        Math.sin(longitudeDifference / 2) *
        Math.sin(longitudeDifference / 2);
    const angularDistance = 2 * Math.atan2(Math.sqrt(haversineValue), Math.sqrt(1 - haversineValue));

    return earthRadiusInKilometers * angularDistance;
  };

  const renderRoute = (
    map: any,
    Maps: any,
    sourceLocation: TLocation,
    destLocation: TLocation,
    key: string,
    mode: TRouteMode = 'driving',
    isRouteActive?: () => boolean
  ) => {
    if (!isValidLocation(sourceLocation) || !isValidLocation(destLocation)) {
      onGPSErrorRef.current?.("Route Error: Invalid source or destination coordinates.");
      return;
    }

    if (isRouteActive && !isRouteActive()) {
      return;
    }

    const sourceMapLocation = new Maps.Location(sourceLocation.latitude, sourceLocation.longitude);
    const destinationMapLocation = new Maps.Location(destLocation.latitude, destLocation.longitude);

    // Add source pin (green) - always show
    const sourcePin = new Maps.Pushpin(
      sourceMapLocation,
      {
        color: new Maps.Color(255, 0, 204, 0),
        title: "Source",
      }
    );
    safePushEntity(map, sourcePin, isRouteActive);

    // Add destination pin (red) - always show
    const destPin = new Maps.Pushpin(
      destinationMapLocation,
      {
        color: new Maps.Color(255, 255, 0, 0),
        title: "Destination",
      }
    );
    safePushEntity(map, destPin, isRouteActive);

    const fitRouteEndpoints = () => {
      if (isRouteActive && !isRouteActive()) {
        return;
      }

      const viewBoundaries = Maps.LocationRect.fromLocations([
        sourceMapLocation,
        destinationMapLocation,
      ]);

      map.setView({
        bounds: viewBoundaries,
        padding: 80,
      });
    };

    const drawFallbackRoute = () => {
      if (isRouteActive && !isRouteActive()) {
        return;
      }

      const fallbackLine = new Maps.Polyline([sourceMapLocation, destinationMapLocation], {
        strokeColor: new Maps.Color(230, 0, 102, 204),
        strokeThickness: 5,
      });

      if (!safePushEntity(map, fallbackLine, isRouteActive)) {
        return;
      }

      fitRouteEndpoints();
      onRouteCalculatedRef.current?.({
        source: sourceLocation,
        destination: destLocation,
        distance: calculateStraightLineDistance(sourceLocation, destLocation),
        distanceUnit: 'kilometers',
        isFallback: true,
      });
    };

    fitRouteEndpoints();

    const routeModeMap: Record<TRouteMode, string> = {
      driving: 'Driving',
      walking: 'Walking',
      transit: 'Transit',
    };
    const routeParams = new URLSearchParams({
      'wp.0': `${sourceLocation.latitude},${sourceLocation.longitude}`,
      'wp.1': `${destLocation.latitude},${destLocation.longitude}`,
      routePathOutput: 'Points',
      distanceUnit: 'km',
      key,
    });
    const routeUrl = `https://dev.virtualearth.net/REST/v1/Routes/${routeModeMap[mode] ?? 'Driving'}?${routeParams.toString()}`;

    fetch(routeUrl)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Route request failed with status ${response.status}`);
        }

        return response.json();
      })
      .then((data) => {
        if (isRouteActive && !isRouteActive()) {
          return;
        }

        const route = data.resourceSets?.[0]?.resources?.[0];
        const routePathCoordinates = route?.routePath?.line?.coordinates;

        if (!Array.isArray(routePathCoordinates) || routePathCoordinates.length === 0) {
          throw new Error(data.errorDetails?.[0] || 'No route path returned from Bing Routes API.');
        }

        const routeCoordinates = routePathCoordinates
          .filter(
            (coordinate: number[]) =>
              Array.isArray(coordinate) &&
              coordinate.length >= 2 &&
              isValidCoordinate(coordinate[0]) &&
              isValidCoordinate(coordinate[1])
          )
          .map((coordinate: number[]) => new Maps.Location(coordinate[0], coordinate[1]));

        if (routeCoordinates.length < 2) {
          throw new Error("No valid route path coordinates returned from Bing Routes API.");
        }

        const routePolyline = new Maps.Polyline(routeCoordinates, {
          strokeColor: new Maps.Color(230, 0, 102, 204),
          strokeThickness: 5,
        });

        if (!safePushEntity(map, routePolyline, isRouteActive)) {
          return;
        }

        onRouteCalculatedRef.current?.({
          source: sourceLocation,
          destination: destLocation,
          distance: Number(route.travelDistance) || calculateStraightLineDistance(sourceLocation, destLocation),
          distanceUnit: 'kilometers',
          duration: route.travelDuration,
          isFallback: false,
        });

        if (isRouteActive && isRouteActive()) {
          map.setView({
            bounds: Maps.LocationRect.fromLocations(routeCoordinates),
            padding: 80,
          });
        }
      })
      .catch((error) => {
        if (isRouteActive && !isRouteActive()) {
          return;
        }

        console.error('Route render error:', error);
        onGPSErrorRef.current?.(`Route Error: ${error.message}`);
        drawFallbackRoute();
      });
  };

  return initMap;
};

export default useBingMaps;
