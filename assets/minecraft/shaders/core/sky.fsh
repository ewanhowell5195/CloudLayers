#version 330
#extension GL_ARB_separate_shader_objects : require

#include <minecraft:fog.glsl>
#include <minecraft:dynamictransforms.glsl>
#include <minecraft:projection.glsl>
#include <minecraft:cloud_trace.glsl>

layout(location = 0) in float sphericalVertexDistance;
layout(location = 1) in float cylindricalVertexDistance;
layout(location = 2) in vec4 clipPos;

layout(location = 0) out vec4 fragColor;

const vec3 NIGHT_TINT = vec3(25.0, 25.0, 38.0) / 255.0;
const float DAY_SKY_LUMA = 0.63;

vec3 view_ray() {
    vec2 ndc = clipPos.xy / clipPos.w;
    mat4 invProj = inverse(ProjMat);
    vec4 a = invProj * vec4(ndc, 1.0, 1.0);
    vec4 b = invProj * vec4(ndc, 0.5, 1.0);
    vec3 dir = a.xyz / a.w - b.xyz / b.w;
    if (dir.z > 0.0) dir = -dir;
    return normalize(transpose(mat3(ModelViewMat)) * dir);
}

void main() {
    vec3 rd = view_ray();
    vec2 camXZ = cloud_cam_xz();
    float camY = cloud_cam_y();

    vec3 sky = ColorModulator.rgb;
    float day = clamp(dot(sky, vec3(0.3, 0.59, 0.11)) / DAY_SKY_LUMA, 0.0, 1.0);
    vec3 tint = mix(NIGHT_TINT, vec3(1.0), day);

    vec3 acc = vec3(0.0);
    float remaining = 1.0;
    for (int i = 0; i < LAYER_COUNT; i++) {
        vec2 hit = trace_layer(rd, camXZ, camY, LAYER_BOTTOM[i], LAYER_DRIFT[i]);
        if (hit.x <= 0.0) continue;
        float alpha = layer_alpha(i, hit.y);
        acc += remaining * alpha * tint * hit.x;
        remaining *= 1.0 - alpha;
        if (remaining <= 0.001) break;
    }
    vec3 color = acc + remaining * sky;

    fragColor = apply_fog(vec4(color, ColorModulator.a), sphericalVertexDistance, cylindricalVertexDistance, 0.0, FogSkyEnd, FogSkyEnd, FogSkyEnd, FogColor);
}
