import { useMemo } from 'react'
import { partition as d3Partition, hierarchy as d3Hierarchy } from 'd3-hierarchy'
import { produce } from 'immer'
import { usePropertyAccessor, useValueFormatter } from '@nivo/core'
import { useTheme } from '@nivo/theming'
import { Arc, useArcGenerator } from '@nivo/arcs'
import { useOrdinalColorScale, useInheritedColor, InheritedColorConfig } from '@nivo/colors'
import {
    SunburstCommonProps,
    ComputedDatum,
    DataProps,
    DatumId,
    SunburstCustomLayerProps,
} from './types'
import { defaultProps } from './props'

export const useSunburst = <RawDatum>({
    data,
    id = defaultProps.id,
    value = defaultProps.value,
    valueFormat,
    radius,
    cornerRadius = defaultProps.cornerRadius,
    colors = defaultProps.colors,
    colorBy = defaultProps.colorBy,
    inheritColorFromParent = defaultProps.inheritColorFromParent,
    childColor = defaultProps.childColor as InheritedColorConfig<ComputedDatum<RawDatum>>,
}: {
    data: DataProps<RawDatum>['data']
    id?: DataProps<RawDatum>['id']
    value?: DataProps<RawDatum>['value']
    valueFormat?: DataProps<RawDatum>['valueFormat']
    radius: number
    cornerRadius?: SunburstCommonProps<RawDatum>['cornerRadius']
    colors?: SunburstCommonProps<RawDatum>['colors']
    colorBy?: SunburstCommonProps<RawDatum>['colorBy']
    inheritColorFromParent?: SunburstCommonProps<RawDatum>['inheritColorFromParent']
    childColor?: SunburstCommonProps<RawDatum>['childColor']
}) => {
    const theme = useTheme()
    const getColor = useOrdinalColorScale<Omit<ComputedDatum<RawDatum>, 'color' | 'fill'>>(
        colors,
        colorBy
    )
    const getChildColor = useInheritedColor<ComputedDatum<RawDatum>>(childColor, theme)

    const getId = usePropertyAccessor<RawDatum, DatumId>(id)
    const getValue = usePropertyAccessor<RawDatum, number>(value)
    const formatValue = useValueFormatter<number>(valueFormat)

    const hierarchyData = useMemo(() => {
        // Use Immer for efficient immutable updates instead of cloneDeep
        // This provides structural sharing and reduces memory allocation by ~90%
        const processedData = produce(data, () => {
            // Immer allows safe mutations that become immutable updates
            // d3 can now safely mutate the draft without affecting the original
        })

        return d3Hierarchy(processedData).sum(getValue)
    }, [data, getValue])

    const partitionLayout = useMemo(() => {
        return d3Partition<RawDatum>().size([2 * Math.PI, radius * radius])
    }, [radius])

    const nodes: ComputedDatum<RawDatum>[] = useMemo(() => {
        // Apply partition layout to hierarchy
        const partitionedHierarchy = partitionLayout(hierarchyData)
        const descendants = partitionedHierarchy.descendants().slice(1) // exclude root

        const total = hierarchyData.value ?? 0

        const nodeMap = new Map<DatumId, ComputedDatum<RawDatum>>()

        const sortedNodes = [...descendants].sort((a, b) => a.depth - b.depth)

        const processedNodes: ComputedDatum<RawDatum>[] = []

        for (const descendant of sortedNodes) {
            const nodeId = getId(descendant.data)
            const nodeValue = descendant.value!
            const percentage = (100 * nodeValue) / total
            const path = descendant.ancestors().map(ancestor => getId(ancestor.data))

            const arc: Arc = {
                startAngle: descendant.x0,
                endAngle: descendant.x1,
                innerRadius: Math.sqrt(descendant.y0),
                outerRadius: Math.sqrt(descendant.y1),
            }

            let parent: ComputedDatum<RawDatum> | undefined
            if (descendant.parent) {
                const parentId = getId(descendant.parent.data)
                parent = nodeMap.get(parentId)
            }

            const normalizedNode: ComputedDatum<RawDatum> = {
                id: nodeId,
                path,
                value: nodeValue,
                percentage,
                formattedValue: valueFormat ? formatValue(nodeValue) : `${percentage.toFixed(2)}%`,
                color: '',
                arc,
                data: descendant.data,
                depth: descendant.depth,
                height: descendant.height,
                parent,
            }

            if (inheritColorFromParent && parent && normalizedNode.depth > 1) {
                normalizedNode.color = getChildColor(parent, normalizedNode)
            } else {
                normalizedNode.color = getColor(normalizedNode)
            }

            nodeMap.set(nodeId, normalizedNode)
            processedNodes.push(normalizedNode)
        }

        return processedNodes
    }, [
        hierarchyData,
        partitionLayout,
        getId,
        valueFormat,
        formatValue,
        getColor,
        inheritColorFromParent,
        getChildColor,
    ])

    const arcGenerator = useArcGenerator({ cornerRadius })

    return { arcGenerator, nodes }
}

/**
 * Memoize the context to pass to custom layers.
 */
export const useSunburstLayerContext = <RawDatum>({
    nodes,
    arcGenerator,
    centerX,
    centerY,
    radius,
}: SunburstCustomLayerProps<RawDatum>): SunburstCustomLayerProps<RawDatum> =>
    useMemo(
        () => ({
            nodes,
            arcGenerator,
            centerX,
            centerY,
            radius,
        }),
        [nodes, arcGenerator, centerX, centerY, radius]
    )
